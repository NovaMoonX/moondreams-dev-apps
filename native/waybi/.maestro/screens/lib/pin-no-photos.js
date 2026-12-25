// Pin looks (pin-looks.yaml): no photo on the test person or Kai, so their pins show their initials. Made-up data only.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
for (const path of [`waybi/myPhoto/${output.me}`, `waybi/circlePhotos/seed-circle-family/${output.me}`, 'waybi/circlePhotos/seed-circle-family/seed-kai']) {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'DELETE', headers: owner });
  if (res.status >= 300) throw new Error(`pin no photos ${path}: ${res.status} ${res.body}`);
}
