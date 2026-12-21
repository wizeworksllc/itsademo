# Private reviewer instructions

## Before submission

The publisher should provide a dedicated, verified ItsaDemo sign-in in each dashboard’s private test access field. Use separate empty workspaces for Google and Microsoft. Check that reviewers can sign in without a personal login, new email verification or a one-time code. Keep passwords out of these files, listings and screenshots. Test the links below after deployment.

## Test instructions to paste into the dashboard

1. Pin the extension. Open https://studio.itsademo.app/workspace and sign in using the supplied review account. Refresh the tab after installing. In Devices, look for the recorder version. No CLI, paid external service or third-party sign-in is needed for this example.
2. Visit https://itsademo.app/recorder and download the Forma scenario. In Workspace choose Scenarios → Import. Select forma.itsademo.json, then Import and open. It contains six steps to create a temporary project in our sample website.
3. Choose Record video → This browser → Link browser. Open https://itsademo.app/forma.html in a second tab. Open the extension on that tab and choose Link for playback or video. Return to Workspace.
4. Review the six actions. Leave automatic private upload unchecked. Choose Confirm and record. Watch the extension add Spring collection to the gallery. The sample runs in memory. Refreshing the sample tab clears the change.
5. The extension opens a review tab with a silent video. Play it, then download the watermarked file. No upload is required. Close the review tab and disconnect the sample tab in Workspace.
6. To test building a scenario, select Capture actions in the editor. On the sample tab, click the extension and choose Capture actions. Click New project, enter sample text, click Create project and choose Finish in Workspace from the extension. Workspace shows the clicks and an empty text field. Supply replacement text or discard the steps. The actual text entered on the website is omitted from action capture.
7. Optional pairing test. In Devices, pair this browser with a test name. Unpair it after the test. Pairing alone does not permit recording. An owner can separately opt into one or repeated private MCP recordings using the approval dialog. The chosen connection can then request takes of that version or all eligible scenarios for the linked site while both tabs are open. Devices → Remove trust revokes this permission.

## Technical review note

The only automatic content script runs at https://studio.itsademo.app/workspace. The toolbar grants temporary access to the chosen tab. Workspace passes user-authored scenario data to the extension. The extension validates the proposed steps, displays the initial actions and permission scope for approval and uses packaged handlers for the supported operations. No JavaScript or WebAssembly is downloaded for execution. See studio.js, playback.js and worker.js. Capture and video are separate actions. The recorder does not request microphone access.
