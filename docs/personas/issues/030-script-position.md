# 030 — Finding a script error on mobile

**Status** Fixed and checked locally\
**Found by** P08, P09 · minor · December 20, 2026 · follow-up to 2321840

## Reproduction

Remove the final brace and apply Script. Finding the reported line inside a long document requires counting line breaks.

## Intended result

Show the caret position, highlight the error location in the editor and keep the invalid text available for correction.

## Confirmation

P09 removed the closing brace on the 360 px layout. Apply returned the caret to line 86 column 1 without changing the text. Typing the brace restored identical JSON. The line ruler tracked scrolling. The Workspace regression also checked the invalid text and focus. See screens/30error and 30edit.
