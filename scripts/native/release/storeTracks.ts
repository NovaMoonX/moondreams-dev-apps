import { readApp, readStoreTracks } from './app.ts';

// Prints the app's store tracks (store-tracks.json) as lines a workflow step can append to $GITHUB_OUTPUT:
//   android_track=<Play track>        the track `eas submit` sends Android builds to
//   android_prompt_now=true|false     true only for Play internal testing, which has no review
//   ios_store=testflight|appstore     what the version gate waits for before asking iPhones
const app = readApp();
const tracks = readStoreTracks(app);
console.log(`android_track=${tracks.android}`);
console.log(`android_prompt_now=${tracks.android === 'internal'}`);
console.log(`ios_store=${tracks.ios}`);
