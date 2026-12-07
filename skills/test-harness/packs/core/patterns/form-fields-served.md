# The service serves every field the form needs

**Claim.** For the story's form, the API serves every required field with the type, format and constraints the contract lists.

**Obligations**

1. service / example / specified: the response contains each listed field with the listed type.
2. service / example / recorded: the schema equals the last approved schema. A person approves each change (`approved_by`).
3. service / generated / implicit: any schema-valid request gets a non-5xx answer.

**List the fields in the claim statement or its acceptance lines.** A check that reads the field list from the response it is checking proves nothing.
