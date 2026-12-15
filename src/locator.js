export function locate(page, target) {
  if (target.within) page = locate(page, target.within);
  if (target.role) return page.getByRole(target.role, { name: target.name, exact: true });
  if (target.label) return page.getByLabel(target.label, { exact: true });
  if (target.text) return page.getByText(target.text, { exact: true });
  if (target.testId) return page.getByTestId(target.testId);
  return page.locator(target.css);
}
