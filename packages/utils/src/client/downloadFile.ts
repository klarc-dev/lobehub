/** Only the application's own exact file route can use its authenticated download flow. */
export const getSameOriginFileProxy = (source: string, base: string): URL | undefined => {
  try {
    const url = new URL(source, base);
    if (url.origin === new URL(base).origin && /^\/f\/[^/]+$/.test(url.pathname)) return url;
  } catch {
    // Invalid URLs are handled by the normal caller path.
  }
};

export const downloadFile = async (
  url: string,
  fileName: string,
  fallbackToOpen: boolean = true,
) => {
  const proxy = getSameOriginFileProxy(url, window.location.href);
  if (proxy) {
    // A navigation sends the app's session cookie and does not need CORS on the redirect.
    proxy.searchParams.set('download', '1');
    const link = document.createElement('a');
    link.href = proxy.href;
    link.download = fileName;
    link.style.display = 'none';
    document.body.append(link);
    link.click();
    link.remove();
    return;
  }

  try {
    // Use better CORS handling similar to download-image.ts
    const response = await fetch(url, {
      // Avoid image disk cache which can cause incorrect CORS headers
      cache: 'no-store',

      credentials: 'omit',

      mode: 'cors',
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);
    }

    const blob = await response.blob();

    // Create download link
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    link.style.display = 'none';

    // Trigger download
    document.body.append(link);
    link.click();

    // Cleanup
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  } catch (error) {
    console.log('Download failed:', error);

    // Fallback: open in new tab if enabled
    if (fallbackToOpen) {
      window.open(url);
    } else {
      // Re-throw the error if fallback is disabled
      throw error;
    }
  }
};
