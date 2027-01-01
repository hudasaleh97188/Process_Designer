# Original browser test report

This report predates the desktop client. See [current verification](verification.md) for the Windows pilot, synchronization and Designer AI tests.

State of 30 December 2026, Node 22.24, Chromium.

| Suite | Tests | Result |
|---|---|---|
| Core and server (`npm test`) | 120 | all passed |
| Browser, against the built app (`npm run test:e2e`) | 39 | all passed |
| Types (`npm run typecheck`) | – | no errors |
| Install, build and start from a fresh copy | – | works |

## What the browser tests cover

- **Drawing:** keyboard only, drag from the symbol list, connect, move, undo and redo, copy as same or new object, delete, rename in all models, step table, automatic layout, every model type
- **Together:** two people in one model, changes without a connection, rights that change while somebody works, readers, hidden folders
- **Control:** review, approval, rejection, four eyes, portal, versions, comparison, restore, method filter, users, access tokens
- **Exchange:** all export formats, ARIS XML to another database, BPMN from outside, Excel and CSV round trip, damaged files, printing, EPC to BPMN
- **Analysis:** checks with repair, simulation, every example query and report, duplicates, matrix, generated models
- **Interface:** Arabic, dark mode, phone width, unnamed controls

## Errors found by these tests and fixed

| Error | Effect |
|---|---|
| The canvas took clicks on its own menu | No context menu command worked |
| Clearing the last attribute removed the attribute container | Undo after naming a new object crashed the page |
| Escape while naming saved the text | Names could not be cancelled |
| Text typed right after Tab was lost | Fast keyboard modelling dropped letters |
| The duplicate search compared nearly everything | 20 seconds for 20,000 objects, now 0.2 |
| Example models were marked as published without a publication | Empty portal |
| Description was missing in exported tables when empty | It could not be filled in with Excel |

## Speed with a large database

200 models with 110 symbols each, 20,300 objects, 86,000 items in total, measured in the browser on a 4-core machine with the server on the same machine:

| Action | Time |
|---|---|
| Open the database | 1.2 s |
| Move a symbol | 60 frames per second |
| Rename an object, until visible | 0.2 s |
| Open the list of 10,000 functions | 1.2 s |
| Check all models | 1.3 s |
| Process report for all models | 2.8 s |
| Browser memory | about 300 MB |

These times include loading the page. Over a slow network the first opening takes longer, because the whole database is loaded.

## Not tested

- Firefox and Safari
- Exchange with a real ARIS system
- More than two people at the same time in the browser, and long-running operation
- Screen readers; only names of controls and keyboard use were checked
- An outside security review
