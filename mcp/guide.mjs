import { tabActions, locators, effects, sample } from '../web/public/model.mjs'
import { fileURLToPath } from 'node:url'

export const guide = {
  purpose: 'Use your current conversation to plan only the workflow the author authorized. No separate chat is needed.',
  privacy: 'Send only demo values. Omit passwords, private URLs, auth codes, account details and conversation transcripts. Never infer consent to perform real actions.',
  draft: 'Provide name, an HTTP(S) url and ordered scenes. Each scene has a name, optional line and steps. Navigation is automatic. Set by to a locator and value to its name. Type and select also require input. Pause duration is milliseconds. Use assert to verify the resulting state.',
  actions:tabActions, locators, effects,
  signIn:'For a signed-in browser walkthrough add {"action":"signIn"} before any login interaction. The author handles sign-in in their own tab, off camera. Never include credentials. Save the returned project as demo.itsademo.json, validate that file and open in Studio with Use browser extension. There is no CLI script for this path. Skip the CLI recording instructions below.',
  limits: 'Use the full CLI for login, private capture, uploads, review profiles or advanced workflows. Never weaken safety rules to fit Studio. Voice is opt-in CLI speech synthesis and can download a model. Leave voice off for a model-free run.',
  example: sample('http://127.0.0.1:4174'),
  next: [
    'Use compile_demo to check a draft. Show the user the intended destination and effects. Flag every external write.',
    'Save the project as demo.itsademo.json to open it in Studio, or save the script as demo.json in the checkout. Do not put the entire tool response into the script.',
    'node bin/itsademo.js validate demo.json',
    'After review, record on the user machine with a new output filename. The sample needs node web/server.mjs running.',
    'node bin/itsademo.js record demo.json --out demo.mp4',
    'Review the resulting MP4 and .run.json. Stop on ambiguous results. Do not replay state-changing steps automatically.'
  ]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(guide, null, 2))
