# Privacy and permissions worksheet

Use this worksheet in both developer dashboards. Confirm the current service practices and portal wording before signing any declarations.

## Single purpose

Create repeatable product demonstrations from a website tab the user selects, by capturing editable steps and replaying approved scenarios as silent video.

## Why each permission is needed

- **activeTab** — When you click the toolbar button, temporarily access the tab you selected. The recorder checks that the site matches the scenario and stops when the linked tab leaves that site.
- **scripting** — Run the extension’s packaged element picker, action recorder and playback handlers in the selected tab. These locate controls, capture interactions and perform the steps you approve.
- **storage** — Keep temporary tab links and playback status in session storage. If you pair a browser, keep its device credential, identifiers, name and automatic upload preference locally until unpaired.
- **tabCapture** — Record silent video of the linked application tab after approval. The recording opens in a local review tab for download or an optional private upload. Users may preapprove private uploads and repeated recording for one MCP connection while Workspace and the linked site are open. The server stores the selected scope and identifiers until removed or invalidated.
- **alarms** — While paired, wake the recorder about every 30 seconds to report availability and check for pending requests, even with Workspace closed. A badge signals requests. The alarm cannot start a recording.
- **Site access** — The automatic content scripts match https://studio.itsademo.app/workspace to exchange scenario steps, recorder status, pairing requests and upload data with the user’s open Workspace. Access to a demonstration site is temporary and user initiated. The store package has no development Workspace match or blanket host permission.

The extension reads its own installation type with management.getSelf to choose the correct update instructions. It does not request management access to other extensions, general browsing history, broad tabs access, desktop capture, downloads or microphone permission.

## Code and scenario review

All executable extension scripts are packaged. Workspace sends the user’s scenario as structured data. The extension checks the linked origin and validates a flat, bounded list of up to 6,000 steps. Built-in operations are click, type, select, hover, assert, focus, highlight, wide view, pause and private sign-in. The user reviews the proposed run in Workspace. There is no facility to run arbitrary JavaScript from a scenario, download executable modules or evaluate strings as code. The paired device check returns a pending indicator.

For reviewers, point to playback.js (validPlan and applyInTab), studio.js, worker.js and devices.js. Distinguish the website’s own scripts from scripts executed by the extension.

**Publisher review required.** [Chrome’s Manifest V3 policy](https://developer.chrome.com/docs/webstore/program-policies/policies) also restricts interpreters for complex remote commands delivered as data. Disclose the Workspace scenario path explicitly, including that scenarios can be imported or authored elsewhere. Do not rely on the absence of eval alone to resolve this question. If clarification is needed, supply the sample and handler list to the store before certifying compliance.

## Data categories to review

Declare data handling, including optional features. A local-only download does not make this a no-data product.

| Category | Use and destination |
| --- | --- |
| Website content | Element selectors, dropdown labels and actions go to Workspace for review. Saved scenarios can contain test values. Silent recordings can show any visible information. An approved upload sends video, step timings, target positions and settings to ItsaDemo for rendering and editing. |
| User activity | Selected clicks, field changes, choices and their ordering create steps. Action capture omits typed field values. Video can still show typed text. |
| Web history / URLs | Account for the selected site, scenario start URL and tab origin checks. This does not require reading the browser history database or collecting a feed of unrelated sites. |
| Authentication information | Pairing issues a device credential, stored locally and sent over HTTPS to ItsaDemo for presence checks without browser cookies. Users sign in to Workspace separately. |
| Personal information and identifiers | ItsaDemo associates work with an account name and email, workspace, device name and identifiers. The service can email a completion still to the author. |

Review other sensitive categories against the dashboard definitions and real use. Recorded website content can incidentally include messages, financial or health information, identities or credentials. Do not promise automatic redaction. Use the privacy policy to explain how to avoid sensitive content.

## Publisher checks before release

- Confirm the support mailbox is monitored, the operator identity is accurate, and service providers, access controls, retention, deletion, encryption in transit and email still handling match the published policy. Confirm the policy applies to every supported region.
- Check that data use and transfers are confined to the requested features, including the Chrome Limited Use restrictions on human access, sales, advertising, lending and unrelated use. Confirm the statements about AI model training. Complete certifications only after this review.
- Verify that local review, manual upload, paired automatic upload and public link sharing are described consistently. Uploaded recordings start private to workspace members. Email recipients can see the still without opening Workspace.
- Review the [Edge developer policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies) and each dashboard’s latest data questions. Keep reviewer access and any passwords out of public listing fields.
