// Restrict documents to the site approved in the terminal. Normal page
// resources (scripts, API calls and images) may use other hosts.
export async function restrictDocuments(context, page, origin) {
  let blocked = false;
  const stop = () => {
    blocked = true;
    void context.close().catch(() => {});
  };
  context.on('page', stop);
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame() && URL.parse(frame.url())?.origin !== origin) stop();
  });
  await context.route('**/*', async route => {
    const request = route.request();
    if (!request.isNavigationRequest()) return route.continue();
    let response;
    try {
      const site = new URL(request.url());
      if (site.origin !== origin || site.username || site.password || request.frame().page() !== page) {
        throw Error('Unapproved navigation.');
      }
      // Routing the original request alone would let redirects pass unchecked.
      response = await route.fetch({ maxRedirects: 0, timeout: 20000 });
      if (response.status() >= 300 && response.status() < 400) throw Error('Use the final destination URL.');
      await route.fulfill({ response });
    } catch {
      blocked = true;
      await route.abort().catch(() => {});
      stop();
    } finally {
      await response?.dispose().catch(() => {});
    }
  });
  return () => {
    if (blocked) throw Error('The recording left the approved site or opened another window.');
  };
}
