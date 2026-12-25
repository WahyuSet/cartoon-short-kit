# Production Notes Log (Numbered, Never Deleted)

Record every user feedback note verbatim as soon as it is given. Turn each note into an explicit rule and an automated or visual check, and re-verify the **entire table** before showing Checkpoint A, Checkpoint B, or final delivery.

| # | Date | User Note (Verbatim) | Rule It Becomes | Check That Enforces It |
|---|---|---|---|---|
| 1 | | "hook terlalu diam / kaku" | Acting starts on frame 0; no character frozen > 12 f; camera smoothly moves | `check_stills.py --held` + `short_qa.py --cam` |
| 2 | | "tanah terlihat pink / keunguan" | Sunlit ground stays warm sand/gold (hue 55–105°); only shadows lean violet | `check_stills.py --ground` + `short_qa.py --ground` |
| 3 | | "tangan / prop tembus badan atau meja" | Use `ctx.addAnchor`, `ctx.placeOn`, `ctx.addCollider` + `clear: true` | `window.auditFrame()` (`AUDIT OK: 0 collisions, 0 reach overflows`) |
| 4 | | | | |
