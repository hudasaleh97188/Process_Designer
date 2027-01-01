// Self-contained synthetic fixtures. This never contacts a language model or reads a user's project.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {zipSync,strToU8} from 'fflate'
import assert from 'node:assert/strict'
import {Repo,toDump} from '@pd/core'
import {preview} from '@pd/core/assistant/compile'
import {readWord} from '@pd/core/assistant/word'
import {fromLines,fromModel,emptyStep,flowProblems,parseProposal} from '@pd/core/assistant/proposal'
import {rank,searchText,sourceQuery} from '@pd/core/assistant/compare'

// Distinct English search targets, plus parallel versions of each procedure.
// Each procedure gives the trigger, actor, check, decision, positive and exception path.
const cases=[
  ['Employee onboarding','Prepare employment forms\nCreate staff record',
    'New hire registration|A signed offer arrives|Recruiter|Review the employment file|Are all forms signed?|Register the employee|Request missing signatures',
    'تسجيل موظف جديد|وصول عرض عمل موقع|مسؤول التوظيف|مراجعة ملف التوظيف|هل تم توقيع جميع النماذج؟|تسجيل الموظف|طلب التوقيعات الناقصة'],
  ['Annual leave management','Verify vacation days\nSchedule staff absence',
    'Staff time off|An employee requests vacation|HR officer|Check the vacation balance|Are there enough days?|Record the absence|Return the request to the employee',
    'إجازات الموظفين|استلام طلب إجازة|مسؤول الموارد البشرية|التحقق من رصيد الإجازات|هل الرصيد كافٍ؟|تسجيل الإجازة|إعادة الطلب إلى الموظف'],
  ['Vendor invoice payment','Reconcile vendor charges\nPay supplier',
    'Paying supplier bills|A supplier bill arrives|Accounts clerk|Match bill and purchase order|Do the amounts agree?|Schedule payment|Ask the supplier for a correction',
    'سداد فواتير الموردين|وصول فاتورة المورد|موظف الحسابات|مطابقة الفاتورة مع أمر الشراء|هل تتطابق المبالغ؟|جدولة الدفع|طلب التصحيح من المورد'],
  ['Password reset','Confirm user identity\nRestore account access',
    'Forgotten login credentials|A user reports a locked account|Service desk|Verify the identity of the user|Is identity confirmed?|Send a reset link|Refer to security',
    'استعادة كلمة المرور|الإبلاغ عن حساب مقفل|مكتب الدعم|التحقق من هوية المستخدم|هل تم تأكيد الهوية؟|إرسال رابط إعادة التعيين|تحويل الحالة إلى فريق الأمن'],
  ['Inventory replenishment','Inspect warehouse quantities\nOrder materials',
    'Stock reorder|A warehouse alert arrives|Storekeeper|Count available stock|Is stock below the minimum?|Order replacement units|Close the stock alert',
    'إعادة طلب المخزون|وصول تنبيه المستودع|أمين المستودع|حصر الكمية المتاحة|هل المخزون أقل من الحد الأدنى؟|طلب كمية إضافية|إغلاق تنبيه المخزون'],
  ['Customer refunds','Inspect returned goods\nReturn money to shopper',
    'Returned purchase|An item is returned|Returns agent|Inspect the product|Is the item undamaged?|Issue a refund|Refer the damage for review',
    'استرداد قيمة المشتريات|استلام منتج مرتجع|موظف المرتجعات|فحص المنتج|هل المنتج سليم؟|رد المبلغ إلى العميل|إحالة التلف للمراجعة'],
  ['Travel expense reimbursement','Review travel receipts\nReimburse staff',
    'Business trip claims|A travel expense report arrives|Travel coordinator|Check the trip receipts|Are all receipts attached?|Reimburse the traveler|Ask for missing receipts',
    'تعويض نفقات السفر|وصول تقرير مصاريف رحلة عمل|منسق السفر|مراجعة إيصالات الرحلة|هل جميع الإيصالات مرفقة؟|تعويض المسافر|طلب الإيصالات الناقصة'],
  ['Supplier registration','Verify vendor license\nCreate vendor master record',
    'Adding a new vendor|A supplier application arrives|Procurement officer|Check the trade license|Is the license valid?|Register the supplier|Request a renewed license',
    'اعتماد مورد جديد|وصول طلب تسجيل مورد|مسؤول المشتريات|فحص الرخصة التجارية|هل الرخصة سارية؟|تسجيل المورد|طلب رخصة مجددة'],
  ['Equipment maintenance','Inspect machine\nSchedule repairs',
    'Repairing machinery|A machine fault is reported|Technician|Inspect the machine|Are spare parts available?|Repair the machine|Request spare parts',
    'صيانة المعدات|الإبلاغ عن عطل في آلة|الفني|فحص الآلة|هل تتوفر قطع الغيار؟|إصلاح الآلة|طلب قطع الغيار'],
  ['Credit risk assessment','Review borrowing history\nAssess creditworthiness',
    'Borrower assessment|A loan request is received|Loan analyst|Review the credit report|Is the report current?|Calculate the credit score|Request a new report',
    'تقييم الجدارة الائتمانية|استلام طلب قرض|محلل القروض|مراجعة التقرير الائتماني|هل التقرير حديث؟|حساب الدرجة الائتمانية|طلب تقرير جديد']
]
const library=cases.map(([name,tasks],i)=>({id:String(i),model:fromLines(name,tasks)}))
const picture=readFileSync('packages/core/test/fixtures/branch.png')
const ns='http://schemas.openxmlformats.org/'
const office=ns+'officeDocument/2006/relationships'
const xml=s=>strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s)
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function word(rows,lang,visual){
  const p=(s,heading=false)=>{
    const ar=/^[\u0600-\u06ff]/.test(s)
    return '<w:p><w:pPr>'+(heading?'<w:pStyle w:val="Heading1"/>':'')+
      (ar?'<w:bidi/>':'')+'<w:spacing w:before="120" w:after="140"/></w:pPr><w:r><w:rPr>'+
      (heading?'<w:b/><w:bCs/><w:color w:val="164C70"/>':'')+
      '<w:sz w:val="'+(heading?38:24)+'"/><w:szCs w:val="'+(heading?38:24)+'"/>'+(ar?'<w:rtl/>':'')+
      '</w:rPr><w:t>'+esc(s)+'</w:t></w:r></w:p>'
  }
  const table=rows.slice(1).map(([key,value],i)=>'<w:tr>'+[key,value].map((s,j)=>
    '<w:tc><w:tcPr><w:tcW w:w="'+(j?6530:2410)+'" w:type="dxa"/><w:shd w:fill="'+
    (j?(i%2?'F1F5F8':'F9FAFD'):'D4EAE8')+'"/></w:tcPr>'+p(s)+'</w:tc>').join('')+'</w:tr>').join('')
  const content=p(rows[0][1],true)+p(lang==='ar'?'إجراء تجريبي ببيانات خيالية':'Fictional procedure for training')+
    '<w:tbl><w:tblPr><w:tblW w:w="8940" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2410"/><w:gridCol w:w="6530"/></w:tblGrid>'+table+'</w:tbl>'
  const diagram=visual==='Picture'?'<w:p><w:r><w:drawing><wp:inline xmlns:wp="'+ns+'drawingml/2006/wordprocessingDrawing" xmlns:a="'+ns+'drawingml/2006/main" xmlns:pic="'+ns+'drawingml/2006/picture">'+
    '<wp:extent cx="5461000" cy="1638300"/><wp:docPr id="1" name="Decision flow"/><a:graphic><a:graphicData uri="'+ns+'drawingml/2006/picture">'+
    '<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="Decision flow"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'+
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5461000" cy="1638300"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>'+
    '</wp:inline></w:drawing></w:r></w:p>':
    visual==='Word shapes'?'<w:p><w:r><w:pict><v:rect id="check" style="width:410pt;height:57pt" fillcolor="#D4EAE8" strokecolor="#127B69"><v:textbox><w:txbxContent>'+p(rows[4][1])+'</w:txbxContent></v:textbox></v:rect></w:pict></w:r></w:p>':''
  return zipSync({
    '[Content_Types].xml':xml('<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels':xml('<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml':xml('<w:document xmlns:w="'+ns+'wordprocessingml/2006/main" xmlns:r="'+office+'" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>'+content+diagram+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1220" w:left="1450" w:bottom="1220" w:right="1450"/></w:sectPr></w:body></w:document>'),
    ...(visual==='Picture'?{
      'word/media/branch.png':picture,
      'word/_rels/document.xml.rels':xml('<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="img" Type="'+office+'/image" Target="media/branch.png"/></Relationships>')
    }:{})
  })
}

const out=process.argv[2]
if(out)mkdirSync(out,{recursive:true})
const send=(name,bytes)=>{if(out)writeFileSync(join(out,name),bytes)}
const name='Training library'
let repo=new Repo([{kind:'group',id:'training',parentId:null,order:0,attrs:{name:{en:name}}}])
for(const item of library){
  const draft=await preview(repo,item.model,{groupId:'training',type:'bpmn',ctx:{locale:'en'}})
  repo=draft.repo
  item.model=fromModel(repo,draft.id,'en')
  assert.deepEqual(flowProblems(item.model),[])
}
send('Training library.pdb.json',JSON.stringify(toDump(name,repo.all())))
const worker=new Worker(resolve('packages/desktop/dist/assistant/embed.cjs'))
const results=[]
const texts=library.map(c=>searchText(c.model))
try{
  for(const [i,[target,,en,ar]] of cases.entries()){
    const a=en.split('|'),b=ar.split('|')
    for(const [j,lang] of ['en','ar','mixed'].entries()){
      const [name,start,role,task,decision,yes,no]=j===0?a:j===1?b:a.map((t,k)=>k%2?t:b[k])
      const labels=j===1?['العنوان','البداية','المسؤول','A · الإجراء','القرار','B · نعم','C · لا']:
        ['Procedure','Start','Responsible role','A · Check','Decision','B · Yes','C · No']
      const rows=[name,start,role,task,decision,yes,no].map((s,k)=>[labels[k],s])
      const visual=['Picture','Word shapes','Table'][(i+j)%3]
      const bytes=word(rows,lang,visual)
      const file=String(i+1).padStart(2,'0')+'-'+lang+'.docx'
      send(file,bytes)
      const {blocks}=readWord(bytes)
      assert.equal(blocks.filter(b=>b.kind==='Table').length,6)
      assert.ok(blocks.some(b=>b.kind===visual))
      for(const [,text] of rows)assert.equal(blocks.filter(b=>b.kind!=='Word shapes'&&b.text.includes(text)).length,1)
      const proposal={name,purpose:'',questions:[],assumptions:[],steps:[
        {...emptyStep('start',start,'start'),source:'S3',next:[{to:'a',condition:''}]},
        {...emptyStep('a',task),role,source:'S5',next:[{to:'choice',condition:''}]},
        {...emptyStep('choice',decision,'xor'),source:'S6',next:[{to:'b',condition:j===1?'نعم':'Yes'},{to:'c',condition:j===1?'لا':'No'}]},
        {...emptyStep('b',yes),role,source:'S7',next:[{to:'end1',condition:''}]},
        {...emptyStep('c',no),role,source:'S8',next:[{to:'end2',condition:''}]},
        emptyStep('end1',j===1?'اكتمال الإجراء':'Action complete','end'),
        emptyStep('end2',j===1?'إحالة الاستثناء':'Exception routed','end')
      ]}
      assert.deepEqual(flowProblems(parseProposal(proposal,new Set(blocks.map(b=>b.id)))),[])
      // Query with only the extracted heading. Expected steps and labels never enter the search.
      const query={name:blocks[0].text,purpose:'',steps:[],questions:[],assumptions:[]}
      const response=once(worker,'message')
      worker.postMessage({id:file,query:searchText(query),texts})
      const [reply]=await response
      assert.ok(!reply.error && reply.id===file && reply.scores.length===texts.length)
      const top=rank(query,library,reply.scores)
      const full=sourceQuery(blocks)
      const context=once(worker,'message')
      worker.postMessage({id:file,query:searchText(full),texts})
      const [second]=await context
      assert.ok(!second.error && second.scores.length===texts.length)
      const documentTop=rank(full,library,second.scores)
      results.push({file,lang,visual,query:query.name,target,position:top.findIndex(c=>c.id===String(i))+1,
        documentPosition:documentTop.findIndex(c=>c.id===String(i))+1,documentMatches:documentTop.map(c=>c.name),
        matches:top.map(c=>c.name),reference:proposal})
    }
  }
}finally{await worker.terminate()}
for(const lang of ['en','ar','mixed','all']){
  const rows=results.filter(r=>lang==='all'||lang===r.lang)
  console.log(lang,'selected text, first',rows.filter(r=>r.documentPosition===1).length,'in top three',rows.filter(r=>r.documentPosition>0).length)
  console.log(lang,rows.length,'read, first',rows.filter(r=>r.position===1).length,'in top three',rows.filter(r=>r.position>0).length)
}
for(const r of results)if(r.position!==1)console.log(r.file,r.query,r.target,r.matches)
send('reference.json',JSON.stringify({library,results},null,2))
send('Review.csv','\ufeff'+[['File','Visual','Expected process','Heading rank','Selected text rank','Positive branch','Exception branch','Review actor','Both branches correct','Unsupported rules','Correction minutes','Review notes'],
  ...results.map(r=>[r.file,r.visual,r.target,r.position||'Outside top three',r.documentPosition||'Outside top three',r.reference.steps[3].label,r.reference.steps[4].label,r.reference.steps[1].role,'','','',''])]
  .map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'))
assert.equal(results.length,30)
assert.ok(results.filter(r=>r.documentPosition>0).length>=27,'Investigate document retrieval regression')
assert.ok(results.filter(r=>r.position>0).length>=27,'Investigate retrieval regression')
