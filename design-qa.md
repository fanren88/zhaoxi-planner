# Design QA

## Visual truth

- Selected reference: `references/selected-design.png`
- Implementation capture: `screenshots/calendar-qa-pass-1.jpg`
- Comparison canvas: `screenshots/qa-comparison-pass-1.jpg`
- State: 2026 年 7 月月历，选中 7 月 19 日，右侧显示当日任务与随手记
- Capture viewport: 1440 × 939 visible browser area

## Pass 1 findings

The full-view comparison was inspected as one side-by-side image, with the reference on the left and the implementation on the right.

- P2: The implementation calendar grid was wider than the reference, making each day cell feel more spacious and less compact.
- P2: Calendar rows were taller than the reference and pushed the final week too far below the captured viewport.
- P2: The selected day cell repeated its tasks even though the reference reserves that cell as a quiet selection marker and exposes details in the right inspector.
- P3: Header controls sat too close to the divider compared with the reference.
- P3: Calendar-cell task markers were solid dots instead of the reference's light outlined circles.

## Remediation

- Inset the weekday row and month grid without moving the month title.
- Use reference-matched fixed calendar row heights for the desktop viewport.
- Suppress task summaries in the selected cell while preserving them in the right inspector.
- Add right-side breathing room to the header actions.
- Replace solid cell markers with outlined icon-library circles.

## Pass 2 and final verification

- Pass 2 comparison: `screenshots/qa-comparison-pass-2.jpg`
- Final comparison: `screenshots/qa-comparison-final.jpg`
- Final implementation capture: `screenshots/calendar-final.jpg`
- The month grid now matches the reference's horizontal inset, compact row rhythm, five-week structure, and quiet selected-day treatment.
- The main calendar/right-inspector divider and inspector content alignment were tuned against the reference.
- The remaining differences are intentional implementation details: live controls use accessible hit targets and all text remains native selectable UI.
- Functional smoke test passed for calendar date selection, navigation to the plan view, and adding a task.

## Result

Final result: passed. No unresolved P0, P1, or P2 issues.
