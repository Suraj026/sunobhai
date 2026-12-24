# Agent Instructions

## Ponytail (mandatory)

- Automatically invoke the installed Ponytail skill before every coding task.
  Prefer the smallest complete solution; reuse existing code and avoid
  unnecessary abstractions, dependencies, and speculative features.
- After implementation, invoke the installed Ponytail review skill on the
  task diff before final verification or committing. Apply justified
  simplifications, not just recommendations. Repeat the review only if
  material changes warrant it.
- Preserve required functionality, correctness, safety, security, data
  integrity, accessibility, and public interfaces. Never weaken tests
  or skip mandatory checks to reduce complexity.
- If either skill is unavailable, report it and apply these principles manually.

## Execution

- Follow the user's approved plan and selected Superpowers workflow.
  Stay within task scope.
- Run the plan's required checks on the final implementation;
  report actual results and unresolved blockers.
- I handle Git staging and commits. Never run `git add`
  or `git commit`; at the end of each completed task,
  provide the exact task-scoped `git add` and `git commit`
  commands for me to run, even if the plan or workflow
  requests a commit.
