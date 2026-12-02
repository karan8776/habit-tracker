# Module 6 · Habit Contract

*Atomic Habits*, chapter 17: a habit contract makes the cost of skipping a habit **visible and social**. You write down what you commit to, what you owe if you break it, and who holds you to it. It is optional, and belongs to one habit.

## 1. User stories
| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| HC-1 | As a user, I write a contract for a habit | From the habit's **Design** tab ("Write a contract") I give a commitment and a consequence (each required, up to 300 characters) and, optionally, a partner's name (up to 80). A habit has at most one contract |
| HC-2 | I sign it | "Sign the contract" saves it and stamps today's date; "Save draft" saves it unsigned. Editing a signed contract keeps the original date. A signed contract can only be changed with "Save changes" |
| HC-3 | I can print or share it | **Print** shows only the contract on the page. **Share** uses the system share sheet; where there is none, **Copy text** copies it as plain text (`contractText()`) |
| HC-4 | I can tear it up | "Tear up the contract" removes it for good (the habit and its history are untouched) |
| HC-5 | I see it on the habit | The Design tab's contract card shows the commitment and whether it is signed |

## 2. Rules
- One contract per habit, keyed by the habit. Another user's habit or contract is a `404`.
- Signing is a flag in the request: `signed: true` stamps `signedAt` (kept when already signed), `false` clears it (`nextSignedAt()` in `@habit/shared`).
- It goes when its habit does. It works **offline** (outbox: `contract.save|delete`; signing offline shows the device's date until the server's comes back) and isn't in the export file.
- A contract is a personal commitment, not a rule the app enforces: nothing about check-ins or streaks changes.

## 3. Screen
`/habits/:id/contract` (a detail screen of the Habits tab): the form, then the contract as a page (`aria-label="The contract"`), then Share / Print / Tear up.

## 4. API
See [API §2.11](../06-api-and-sync.md#211-habit-contracts-phase-7). Shared schemas and pure rules are in `packages/shared/src/contract`.
