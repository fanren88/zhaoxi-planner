# Design QA — 右侧多任务列表与添加任务区

- Source visual truth: `/var/folders/gd/js5l93256s3536vljshfpbr00000gn/T/codex-clipboard-fc16cf82-d9c9-41c0-b75d-3a596e708a83.png`
- Normalized source: `/Users/azure/Documents/ai-project/plan/prototype/design-qa-source-normalized.png`
- Implementation screenshot: `/Users/azure/Documents/ai-project/plan/prototype/design-qa-day-panel-final-clean-1024x624.png`
- Combined comparison: `/Users/azure/Documents/ai-project/plan/prototype/design-qa-comparison-final.png`
- Viewport: 1024 × 624 CSS px
- Source pixels: 2560 × 1562 (Retina capture, normalized to 1024 × 624)
- Implementation pixels: 1024 × 624 at device scale factor 1
- State: light theme, August 2 selected, overdue organizer expanded, multiple daily tasks, composer visible

## Full-view comparison evidence

The normalized source and final implementation are placed side by side in `design-qa-comparison-final.png`. The source shows the failure state: the last task and the composer compete for the bottom of the day inspector. The implementation keeps the existing calendar and day-inspector composition while giving the task list a bounded, independent scroll area. The composer remains fully visible at the bottom.

The implementation uses the browser's local seeded data (11 organizer items and 13 daily tasks), so task titles and organizer content differ from the source. This makes the final state more stressful than the source while preserving the same component hierarchy and viewport.

## Focused region comparison evidence

No separate crop was needed because the day inspector occupies the full right third of both normalized frames and the relevant list/composer boundary is clearly readable in the combined comparison.

## Required fidelity surfaces

- Fonts and typography: unchanged; existing SF/PingFang system typography, weights, wrapping and truncation remain intact.
- Spacing and layout rhythm: fixed. The day header and organizer no longer scroll with the task list; the list consumes remaining space and the composer has its own stable 82 px track with an 8 px separation.
- Colors and visual tokens: unchanged. The fix uses the existing surface, hairline and radius tokens.
- Image quality and asset fidelity: no image assets are involved in this component; existing library icons are unchanged.
- Copy and content: unchanged. “添加任务”“时间”“类别”“重复” and organizer copy remain as before.

## Comparison history

### Iteration 1

- Finding: **P1 — Persistent task creation control is obscured by long task content.**
- Evidence: in the source capture, the final task row and “添加任务” share the same lower area, making the primary creation control hard to use.
- Fix: changed `.day-panel` to a clipped flex frame, made `.day-task-list` the only vertically scrolling region, and made `.add-task-form` a non-shrinking solid-surface footer above the list.

### Iteration 2

- Finding: **P2 — An expanded organizer can consume nearly all task-list height on a short viewport.**
- Evidence: with 11 organizer items at 1024 × 624, the previous 300 px group cap left only 51 px for daily tasks.
- Fix: capped `.overdue-groups` at `min(300px, 28vh)`. The same viewport now leaves about 176 px for daily tasks while retaining independent organizer scrolling.

### Post-fix evidence

- Day panel: 606 px high.
- Composer: fully visible and stable at the bottom.
- Daily task list: independently scrollable; `scrollHeight` 774 px versus `clientHeight` 176 px in the expanded organizer state.
- Bottom-scroll check: the last task ends at the list boundary and does not enter the composer.
- Time, category and recurrence popovers remain within the 1024 × 624 viewport.
- Browser console errors/warnings: none.

## Findings

No remaining actionable P0, P1 or P2 issues were found for this fix.

## Open questions

None.

## Implementation checklist

- [x] Keep the composer visible with long task lists.
- [x] Scroll only the task list.
- [x] Preserve access to the expanded organizer.
- [x] Keep time, category and repeat popovers usable.
- [x] Check the matching light-theme viewport.
- [x] Check browser console output.

## Follow-up polish

No P3 follow-up is required for this scoped fix.

final result: passed
