# Access is denied unless granted

**Claim (quality: security, hard_stop).** A caller without the required role is refused by every protected operation.

**Obligations**

1. service / example / specified: one refusal per operation for an anonymous caller and for a wrong-role caller.
2. service / generated / specified: for any operation in the route table and any role not granted, the answer is 401 or 403.
3. static / example / implicit: no secret is present in the diff.

Mark the claim `hard_stop`: a failure halts instead of rejecting.
