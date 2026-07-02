# **DAG** = **Directed Acyclic Graph**

# It's a way to represent tasks that have dependencies on each other, where:

- **Directed** — edges go one way (Task A must finish before Task B starts)
- **Acyclic** — no cycles (Task B can't also depend on Task A, no loops ever)
- **Graph** — nodes (tasks) connected by edges (dependencies)

# In The Founder's context:

```
[Research Topic]
       ↓
[Write Outline] → [Write Section 1]
                         ↓
                  [Write Section 2]
                         ↓
                  [Edit & Polish]
                         ↓
                  [Final Deliverable]
```

The planner generates this structure. The executor then walks it in **"dependency waves"** — meaning it finds all tasks whose dependencies are already done and runs those next. Tasks with no dependencies between them could theoretically run in parallel; tasks that depend on upstream output wait.

The "acyclic" constraint is critical: if Task B depended on Task A and Task A depended on Task B, you'd have a deadlock — nothing could ever start. A DAG guarantees there's always a valid execution order.