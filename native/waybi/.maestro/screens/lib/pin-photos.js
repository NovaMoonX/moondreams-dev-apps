// Pin looks (pin-looks.yaml): puts the made-up face from src/dev/samplePhoto.ts on the test person and on Kai, as the
// app's photo upload writes it (src/data/photos.ts), while the map is already open, so a photo loads after the pin was
// first drawn (Nova's empty pin, Dec 25). Made-up data only.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`pin photos ${path}: ${res.status} ${res.body}`);
};
const photo = { jpeg: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCABgAGADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDpqKKK8k9IKKKKACiiigAooooAKKKKACiiigAooooAKKKmtot7bmGVH86EribsJFA0nJ+UepqwttGOoJ+pqaitFFIhyZCbaIjgEfQ1BLbMvKfMPTvV2im4oE2ZlFWbqLH7xR/vVWrJqxadwooooGFFFFABWhEuyNVxjA5rPrSByMjpVwIkLRRRVkhRRRQAhAIIPQ1mkEEg9RWnWdIcyMR0yaiZURtFFFQWFFFFABV63ffEB3Xg1Rp0UhjfcPxFOLsxNXNGimRyLIMqfr7U+tTMKKKa7qi5Y4FACSv5cZbv2rPqSaUyt6AdKjrKTuWlYKKKKRQUUUUAQz3MNvt859u7pwTUX9pWf/Pb/wAdP+FVNc/5Yf8AAv6VlV62FwFOrSU5N3f+focNbFThNxSR0I1O0ByJiD7Kf8KlXW4B1mB+qH/CuZoro/sykur/AA/yMfrk+yOmOtwEcTAfRDUTapasctOSf90/4Vz1FH9mUn1f4f5B9cn2R0H9pWf/AD2/8dP+FSQ3cE7lIpNzAZxgiubrQ0X/AI+3/wCuZ/mKxr5fSp03NN6f12NKWKnOai0jbooorxz0AooooAydc/5Yf8C/pWVWrrn/ACw/4F/SsqvpMB/u8fn+bPIxX8V/10Ciiiuw5wooooAK0NF/4+3/AOuZ/mKz60NF/wCPt/8Armf5iubGfwJehtQ/iI26KKK+YPZP/9k=', updatedAt: Date.now() };
put(`waybi/myPhoto/${output.me}`, photo);
put(`waybi/circlePhotos/seed-circle-family/${output.me}`, photo);
put('waybi/circlePhotos/seed-circle-family/seed-kai', photo);
