const { Worker } = require('node:worker_threads')

// Run the sample service off the UI thread and never fall back to a network request.
function createPractice(script, file) {
  const worker = new Worker(script, { workerData:{file} })
  let last = 0, stopped = false
  const pending = new Map()
  const receive = key => new Promise((resolve,reject)=>{
    pending.set(key,{resolve,reject})
  })
  const ready = receive(0)
  function stop() {
    if (stopped) return
    stopped = true
    for (const waiter of pending.values()) waiter.reject(Error('Could not run the practice workspace. Reopen it from Projects.'))
    pending.clear()
    void worker.terminate()
  }
  worker.on('message', ({key,response}) => {
    pending.get(key)?.resolve(response)
    pending.delete(key)
  })
  worker.once('error',stop)
  worker.once('exit',stop)
  return {
    ready, stop,
    request(method,path,body) {
      if (stopped) throw Error('Practice workspace has closed')
      const key = ++last
      worker.postMessage({key,method,path,body})
      return receive(key)
    }
  }
}
module.exports = {createPractice}
