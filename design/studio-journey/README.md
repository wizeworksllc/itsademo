# Studio journey exploration

Open [the offline prototype](../../platform/.local/studio-journey/Studio.html) or [the desktop and phone comparisons](../../platform/.local/studio-journey/Journey.pdf) on the design machine. Use the menu along the bottom to jump between screens. This menu is for design review only.

## What to try

1. Sign in with the sample account. Choose **Create a project in Forma**. Follow the outlined targets, review the steps, start the recording and download the MP4.
2. Choose **Record once** in the bottom menu. Start recording, do the same task and finish. Compare the number of decisions, when recording starts and whether you expect a project to be created twice.
3. Restart and choose **Find a product by price**. Try the separate private sign-in and the mobile-sized controls. During recording, go to **My videos** and wait for the result. Open the sample email, sign back in and download the right file.
4. Try **I already have a script** from New demo. The bundled store script skips the practice run.

The two MP4s are real sample recordings. Accounts, website interaction, recording, visibility, script selection and email are simulated. The standalone HTML has no external requests, sends no email and has no persistent storage. Keep it open while testing background progress. The working downloads always return the included MP4s. The mobile views are Chrome viewport checks.

## What should change

The current [dashboard](../../platform/index.html) presents workspace, project, Edit project, Open Studio, Assemble and recorder options together. A new author has to understand the product structure to choose a first action. A finished MP4 is behind Review, with another route into Studio.

- Start new authors on one task. Pick the personal workspace and cloud browser by default. Keep workspace management, pairing and advanced editing available separately.
- Let returning authors download directly from My videos. An email link should return to that recording after sign-in.
- Keep sign-in to Studio distinct from signing in to the site being demonstrated. Never record the private login. Explain when step capture and video capture begin.
- Keep the default private and make any public link an explicit choice. Remind authors that the email includes a still even if playback is private.
- Reserve Assemble for combining or editing takes. A single completed take already has an MP4.

## Decision to test

**Use the first pass for actions that change data.** A practice pass against a real site can create a project, publish a post or send a message. A later replay may do it again. For a first recording, prefer Record once. Keep script replay available for intentional repeat runs and scripted demos in a safe environment. Before replay, identify actions that change data and require an explicit start. Undoing a step in the editor cannot reverse a change on another website.

Turning live clicks into reusable steps and capturing the first pass directly in the cloud are design proposals. The current hosted recording path runs prepared steps. Both approaches need separate engineering work, including an off-camera sign-in boundary and safe treatment of typed values. Neither needs an embedded AI model.

## Rebuild locally

Run these from the repository root with its installed dependencies, FFmpeg and Chrome. The build accepts an optional directory relative to this folder containing the matching private test samples named device.mp4 and managed.mp4. The timing and interaction targets are specific to those recordings.

```sh
node design/studio-journey/build.mjs
node design/studio-journey/check.mjs
node design/studio-journey/review.mjs
```

Generated files stay under the ignored platform/.local directory. The standalone HTML embeds both sample movies and the PDF includes stills. Neither is part of the website build.
