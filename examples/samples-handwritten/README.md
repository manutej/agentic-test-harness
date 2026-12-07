# Hand-written sample reports

These three files are JUnit XML written by hand, in the layout pytest produces. No browser was driven and no API
was called to make them. They exist so the showcase (`docs/index.html`) can show how a browser check and a
service check are recorded and gated; the CLI output shown beside them is real.

| File | Stands for |
|---|---|
| `ui.sample.handwritten.xml` | one Playwright check of a user story passing |
| `service.sample.handwritten.xml` | three form-field checks of an API passing |
| `service.schema-drift.handwritten.xml` | the same three checks after the API dropped a field |

Everything under `examples/*/reports-sample/` is, by contrast, real output of pytest and Hypothesis.
