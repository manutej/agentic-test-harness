# Creating twice creates once

**Claim.** Sending the same create request twice results in one record and the second answer points to it.

**Obligations**

1. service / example / specified: post twice, count one.
2. service / generated / relational: `core/idempotence` over any valid payload.
3. product / example / specified: a double click on submit shows one confirmation.
