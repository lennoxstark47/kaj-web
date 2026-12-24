// CloudFront Function for the default behaviour only, on "viewer request".
// Addresses such as /w/shebok/MED/board are screens, not files, so they all get index.html.
// Don't use CloudFront's custom error responses for this: they would also replace the API's errors.
function handler(event) {
  var request = event.request;
  var last = request.uri.split('/').pop();
  if (last.indexOf('.') === -1) request.uri = '/index.html';
  return request;
}
