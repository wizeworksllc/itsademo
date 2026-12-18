# ItsaDemo! web project

The [product brief](docs/PRODUCT.md) describes who Workspace is for, what to test, and how to sequence the work. The [architecture](docs/ARCHITECTURE.md) covers the script contract, trust boundaries, and future services.

## Run locally

Use the [CLI repository prerequisites](../README.md#first-recording). In a fresh checkout, run `npm ci` from the repository root. If dependencies are already installed, skip that step. Start the site from the root.

```powershell
node web/server.mjs
```

Open [the home page](http://127.0.0.1:4174/) or [Workspace](http://127.0.0.1:4174/workspace). To pick another port, set `$env:PORT = '4180'` first. Use the same browser, hostname and port to return to existing drafts.

## Record from Workspace

Open [Workspace](http://127.0.0.1:4174/workspace) and select **Record**. Check the starting address, expand each scene to review the steps and select **Start recording**. The Forma sample uses a temporary gallery that resets on reload. Workspace saves the current version and runs the local CLI engine in a fresh browser. The local recorder supports the Workspace action set, applied brand and presentation switches. Keep Voice off for model-free recording.

You can close the panel and keep editing. The **Recording** button brings it back. Reloading the page checks the saved take ID without repeating any steps. Keep the server running. Only one take can run on this server at once. **Stop recording** ends that take’s worker. Changes already made in the target app can persist.

Choose **Review take** to watch a successful capture with its step report. **Inspect failure** opens a failed report when one is available. Use **Latest take** or **History → Open take** to revisit the result. **Save MP4** and **Report** download independent copies. The standalone **Review** button opens the sample and manual file picker.

Workspace stores results under `web/.local/takes/<id>/`. Closing Workspace, clearing browser data or removing a project leaves these files on disk. Browser history holds the IDs used to reopen them. Preserve any needed copies and handle sensitive output accordingly. After a crash, an interrupted take’s `work` folder can contain raw footage and script input. Check local files and external state before trying again.

Run the web server only on your own machine. Do not proxy it to the internet or use it for the hosted MCP service.

### Apps with a sign-in

Set the project’s **Starting URL** to a normal HTTPS page in the app, such as `https://app.rocketease.com/`. Keep credentials, private links and authentication callbacks out of drafts and steps. Choose **Record** and select a mode for this take. Reopening the setup always selects **Fresh browser**.

- **Fresh browser** runs the script in a temporary browser. Use it for public pages and the local sample.
- **Saved profile** uses the same dedicated Chrome profile as `itsademo login` for this exact HTTPS origin. Choose **Open sign-in** or **Check sign-in**, sign in to your test account privately, then close every window for that profile. The sign-in window opens at the site root with capture off. A profile can exist with an expired session. Review every step before choosing **Run with profile**. The script can change real data, and the recorder restricts scripted navigation to the starting site. On Windows you can include the address bar in either scripted mode.
- **Supervised** opens standard Chrome and the floating ItsaDemo panel on Windows. Start with a new project and the default pause step if you have no script. Close any existing dedicated windows first. Select **Open capture panel**, check that the panel says **Paused**, then sign in. Focus Chrome and use **Record** for safe screens. The recorder follows eligible Chrome popups in the same session. Check its status after focus changes. **Pause** before entering private information. You control every action, including any consent or account changes. **Save** finishes the recording. **Discard** removes the footage. Close dedicated Chrome after finishing.

Supervised capture includes the address bar and skips scripted actions, branding, narration and effects. Check the full MP4 for personal information and sensitive URLs. Workspace shows session events, including paused time, separately from playback. A saved take proves only that a video was made. Check coverage and [provider requirements](../docs/CAPTURE.md) separately. Imported supervised reports open in Review without being attributed to a script.

## Try a release update

1. Play the gallery walkthrough. Open Workspace and switch between **Sample** and **Script**. The sample is a fixed recording of the fictional [Forma app](public/forma.html).
2. In scene 2 change the typed value from “Brand refresh” to “Spring launch”. In scene 3 update the **Assert** and **Highlight** heading targets to the same name. The preview still shows the original clip.
3. Turn on captions to use the existing scene lines. Keep voice off for a silent run without a speech model download.
4. Choose **Record** to make a new take in Workspace. To use a terminal instead, choose **Export script** and **Download JSON**. Put `demo.json` in the repository root. Keep the web server running so Chrome can reach the gallery. From a second terminal in the root, run the following commands.

```powershell
node bin/itsademo.js validate demo.json
node bin/itsademo.js record demo.json --out web/.local/spring.mp4
```

Create `web/.local` first if needed. Pick a fresh movie name for each take. Inspect the MP4 and adjacent run evidence. Use **Projects** to start a blank draft or make another copy of the sample.

Workspace stores text in local storage, including typed values, URLs, scene lines and saved versions. Use test data. Avoid credentials and sensitive URLs. Clearing site data removes drafts and history. If another tab saves changes, the current tab reports unsaved changes. Download a project before reloading.

## Projects and history

Visit [Projects](http://127.0.0.1:4174/workspace#projects) to search drafts, import an editable `demo.itsademo.json` or start a new walkthrough. **Save project file** exports the current draft including unused scene lines. **Export script** generates a separate `demo.json` for CLI recording. Full CLI scripts may include unsupported controls and cannot be imported as portable projects.

Use **History → Save version** to keep a snapshot. Downloading a script also saves one. Choose **Name version** to give it a label such as “December release”. **Open as copy** creates another editable project. **Compare versions** shows changes between two saved versions or a version and the current draft. It includes scene text even when both voice and captions are off.

**Record** opens the selected version for its first recording. **Rerun** opens it again with a fresh browser selected. Your current draft stays in the editor and the result goes back to the selected version. Review the destination and steps each time. For clicks, typing or selections outside the local sample, check the approval box before starting. Inspect the app for side effects from earlier runs, especially after a failure or cancellation.

**Add run report** matches an imported CLI `.run.json` to the newest saved version with the same generated script bytes. Reformatting JSON or changing line endings changes the hash. Workspace keeps a summary of imported reports in browser storage. Local takes retain their files on the recording server.

### Back up and restore a project

Use **Save project file** for a small editable script draft. Use **Back up** when moving a project to another Workspace installation or before clearing browser storage.

1. Finish any recording or render for the project. Open [Projects](http://127.0.0.1:4174/workspace#projects) and choose **Back up** on its row. On small screens, use the download icon.
2. Check the counts and choose **Download backup**. Keep the `.itsademo` file in a private location, ideally on a separate drive. It is unencrypted and can contain unmasked originals, audio, entered text and sensitive URLs. Use a reviewed MP4 for distribution.
3. On the destination computer, start Workspace, open **Projects → Restore backup** and select the file. Check the project name and contents, then choose **Restore copy**. This creates a separate project with its own media. Existing projects stay intact. Look for **Restored copy** in Projects.
4. Open **History** and **Assemble → Saved cuts**. Play a recording, check the timeline and render a saved cut before retiring your original. Check target addresses and sign in separately before rerunning any actions.

The backup includes the working draft, saved versions, local take reports and media, mask plans, assembled videos, the current timeline, saved cuts, captions, referenced brand snapshots and imported audio tracks. Imported MP4s use Workspace's editing copies. Externally added CLI reports retain their history summaries. Keep original external files separately.

Browser profiles, reviewer comments, live links and active approvals stay behind. Restoring never records, publishes or grants approval. Only restore trusted backups. File checks detect corruption and cannot establish who made a backup.

The local format supports up to 1,000 media entries, a 64 MiB index and an 8 GiB file. Browser download and local storage limits still apply. A missing recording or changed media file blocks backup. Recover the source file before retrying. Each restore requires space for another copy of the media.

### Cover private details

Open **History → Open take → Review take → Privacy masks** on a completed, verified Workspace original. Scripted takes, supervised takes and imported editing copies are supported at 30 fps, up to 256 MiB. For direct masking outside Workspace, see the [CLI redaction guide](../README.md#mask-an-existing-recording).

1. Pause on a sensitive frame. Drag over the detail or choose **Add mask** and enter its position and size in source pixels. Pull the bottom right corner to resize. Leave a margin around text.
2. A mask starts out covering the full video. Step through the recording and use **Start here** and **End here** to limit its duration. Frame numbers start at zero and include both ends. Use separate masks if details move. Workspace supports up to 64 opaque rectangles. It does no automatic detection or tracking.
3. Workspace saves the plan with the original in this browser. **Mask plan** downloads a separate JSON file tied to the original MP4. To use it from the repository root with that exact file, run `.\itsademo.cmd redact movie.mp4 --masks privacy.masks.json`.
4. Choose **Create masked copy**. FFmpeg permanently covers those pixels in a separate, silent MP4. Burned-in captions still show outside the boxes. In **Review take**, use each mask’s **Start** and **End** buttons to check the boundaries, then watch the whole video before approving or sharing it. For changes, reopen the original and render a new copy. A rerun records a new original with no masks applied.

**Revoke any link that exposes private details.** Creating a copy leaves all approvals and links alone. Replacing approval updates the approved viewer and embed. Existing private review links stay pinned to their original take until revoked or expired. Revocation cannot recall downloaded files.

### Import an MP4

Open [Assemble](http://127.0.0.1:4174/workspace#assemble) and choose **Import MP4** beside **Project recordings**. A blank project works without a starting URL. Choose a local file and keep the editor open while Workspace prepares and verifies the editing copy. **Cancel import** stops conversion.

Workspace adds the clip to the timeline and saves the editing copy in History as **Imported MP4**. Rename the chapter before sharing. Undo removes the new chapter and keeps the take available for reuse. Importing never runs a script, approves a take or changes a shared link.

Use an unprotected MP4 up to one hour long and up to 4K UHD (8,294,400 pixels, maximum side 4,096). The input and editing copy must each fit within 256 MiB. Workspace uses local FFmpeg to create a 30 fps H.264 copy with the first audio track, if present. Rotation is applied to the picture. Extra audio tracks, subtitle tracks and embedded chapter markers are omitted. Check picture and sound before sharing. The original file stays unchanged.

### Assemble a video

Choose **Assemble** beside **History** above the scene timeline, open **History → Assemble**, or go directly to [Video assembly](http://127.0.0.1:4174/workspace#assemble). For a new project, choose **Open recorder** or [import an MP4](#import-an-mp4). Assembly uses local FFmpeg and FFprobe. It never opens an app or repeats recorded actions.

1. Select a project recording and choose **Add clip**. You can use scripted takes, supervised recordings, imports and masked copies across saved versions. Choose the masked copy if an original contains private details. Mask plans alone do not cover pixels.
2. Enter a chapter name. The name appears in the MP4 and on shared watch pages. Keep private details out of titles.
3. Scrub the source, step one frame at a time, then choose **Start here** and **End here**. Both frames are included, starting at frame zero. **Play trim** previews the selection. **Full clip** restores the entire range.
4. Add another take, or duplicate a clip and trim it to a different section. Use the arrows to reorder chapters. Choose **Mute clip** to silence a section. Workspace saves the current edit in this browser as you work.
5. Add optional [title cards and transitions](#title-cards-and-transitions). Check for any titles already present in your source recordings.
6. Choose **Create video**. The first recording determines the resolution and the version that receives the new take, even when a card comes first. Other sizes fit inside that frame with black padding. Workspace preserves audio where enabled and adds silence elsewhere. Muting all audible clips produces a silent MP4.
7. Open **Review take**. Select chapter names to inspect cuts, then play through the result before approving it. Rendering leaves existing videos, approvals and links alone.

Use up to 24 chapters at 30 fps, including cards and at least one recording. The browser can verify source and output files up to 256 MiB each. Larger outputs can be downloaded but cannot be approved or shared in Workspace. Reopen **Assemble** to edit the current sequence. To restore a previous cut, find its video in History and choose **Edit assembly**. Workspace asks before replacing a different draft. The project download excludes local recordings and the sequence.

### Save and compare cuts

1. Open [Assemble](http://127.0.0.1:4174/workspace#assemble) and choose **Saved cuts** beside Undo. Enter a name such as “Full walkthrough” and choose **Save cut**. You can keep an unfinished edit without rendering a video.
2. Try another edit. Expand the saved cut to compare chapter order and duration. Open **Caption changes** for changed lines and timestamps or **Audio changes** for levels, starts and fades. These sections appear when the tracks differ.
3. Choose **Preview** to watch the saved version with its brand, effects, sound and captions. If the current edit differs and contains a recording, switch between **Saved cut** and **Current edit**. Workspace prepares each version locally on first use. Closing the preview releases both videos. Your draft and History stay unchanged.
4. **Match footage** looks for the same source frame, even after trims, speed changes or reordering. If the frame is missing or appears more than once, Workspace falls back to the timestamp or the final frame of a shorter video. Choose **Keep timestamp** to compare pacing instead.
5. Jump to a chapter or step through individual frames using the arrows. **Inspect frame** pauses playback and hides the video controls so you can check the entire picture. Clear it to resume using the player.
6. Choose **Back to saved cuts** and then **Restore** to return to that edit. Workspace saves the current edit as **Before restore** if it has content and no matching saved cut. **Undo** also returns to the previous edit while Assemble stays open.
7. Expand a saved cut to rename or delete it. Deleting a saved cut leaves the active draft, original files, rendered videos, approvals and links alone.

Saved cuts belong to this project in this browser. They reference the original local recordings, brand artwork and audio. Keep those files available. The project download excludes saved cuts. Deleting the project or clearing browser storage removes them.

### Create a video from a saved cut

1. Open **Assemble → Saved cuts** and choose **Create video** beside the cut you want. The working timeline stays in place. Workspace checks the recordings and saved brand and asks before using any unmasked originals. You can cancel during the checks or while the video renders.
2. Choose **Save assembly MP4**. If the video has captions, download **SRT** or **VTT** from the same panel. The files share a name based on the cut name. The first recording determines the resolution and the version that receives the new take in History.
3. Close the result panel to return to your saved cuts and keep editing with your undo history. **Review take** leaves Assemble and opens the rendered video. You can also return later through **History → Open take**. Each take keeps the name used when you created it, even if you rename or delete the cut.

If you saved an unfinished cut, **Restore** it to fill in missing titles, labels or captions before rendering. A video needs at least one recording.

### Edit chapters together

1. In **Assemble → Chapters**, choose **Edit chapters** beside **Chapter order**. The current chapter is already checked. Pick any combination of chapters, or use **Select all** or **Clear** to start over.
2. To make a shorter version, keep **Save as new cut** and give it a name. The result shows the original chapter numbers in playback order and the new duration. For example, choosing 1 and 3 skips chapter 2 and closes the gap.
3. Workspace keeps the selected caption lines, recording volume and mute settings. It leaves out separate voiceover and music by default. Choose **Play from start** for either track to play it continuously from 0:00. Skipping chapters does not cut matching sections out of that audio.
4. Check **Review caption changes** when available and choose **Preview** to watch the proposed cut. Choose **Save cut** to open the list of saved cuts. Choose **Create video** beside the shorter version to export it while keeping your working edit unchanged.

To change the working edit, choose **Move together**, **Duplicate** or **Remove** instead. For moves and copies, choose the beginning or a chapter to place the group after. Workspace keeps the selected chapters in their original order. Timing options start with the project's **Follow edits** settings. When duplicating, choose **Copy lines** to include the captions. Feedback stays with the originals.

**Undo** reverses the group change in one step. Removing chapters also saves **Before removal** if no matching saved cut exists. Removing every chapter clears the timeline and keeps the captions and added audio available.

### Reuse chapters from another cut

1. Open **Assemble → Saved cuts**. Expand a saved cut and choose **Use chapter**. While watching a saved version in **Preview**, choose **Use this chapter** to start with the chapter on screen.
2. Choose a recording or title card. For more than one, choose **Select multiple**. Check the chapters you want or choose **Select all** and uncheck any you want to skip. Workspace keeps the saved order and shows the combined duration.
3. **Insert** adds the selection at the beginning or after a chapter. **Replace** starts at the chapter you choose. Use **Through** to include consecutive chapters in the current edit. The number you bring in can differ from the number you replace. The result must fit within 24 chapters.
4. Keep caption times fixed, move existing lines with the edit or copy the selected chapters’ lines. Copying preserves the parts of current lines outside the replaced range. Later lines shift by the change in duration. The current caption style takes precedence. Expand **Review caption changes** to check the text and timing.
5. Adjust voiceover and music starts independently. The initial choices follow the project’s **Follow edits** settings. With equal chapter counts, linked times follow each chapter in order. With unequal counts, they scale across the replacement as a whole. Changing the options here affects only this edit.
6. **Preview edit** starts at the first proposed chapter. Switch to **Current edit** to compare. **Back to chapter** returns to the same options. The recordings bring their trims, speed, freezes, camera moves, annotations and mute settings. The current edit keeps its brand, transitions and audio mix.
7. Apply the insertion or replacement. Workspace verifies all selected sources before changing the draft. Cancelling or failing verification leaves the original edit intact. **Undo** reverses the entire change in one step. A replacement saves the current draft as **Before replacement** if no matching cut exists. The source cut stays available.

### Replace footage in a chapter

1. Record a new take, or prepare an MP4. In **Assemble → Chapters**, select the recording chapter you want to change. If only part needs updating, split the chapter at both ends of that part.
2. Choose **Replace footage**. Select another recording from this project or choose **Import MP4**. Original takes marked for privacy masking are excluded from the replacement list. Use a masked copy instead. Completed imports remain in History even if you cancel the replacement.
3. Compare the muted source footage side by side. Scrub the replacement or use **Play range**. The current side shows the corresponding point in the old trim. Assembly effects and mix are omitted from this comparison.
4. **Fixed length** keeps the original number of source frames. Adjust either endpoint or scrub and choose **Start here** or **End here** to move the whole range. For a different duration choose **Full recording**, a named scene from a take with recorded boundaries, or **Custom range**. Frame numbers start at zero and include both endpoints.
5. Check the duration and sound before applying. The chapter keeps its name, speed and transition. Camera moves, annotations and freezes can carry over. Their positions scale to the new range. Freeze durations stay fixed. If keyframes or freezes would overlap, choose a longer range or turn off the affected edits.
6. When the duration changes, use **Adjust timing** to select affected tracks individually. The initial choices match **Follow edits**. You can override them for this replacement. **Compare caption times** shows the proposed changes. The editor adjusts caption boundaries inside the chapter and shifts later ones by the duration difference. It keeps every line at least one frame long. If there are too few frames, choose a longer range or leave **Captions** unchecked.
7. **Voiceover start** and **Music start** adjust where those tracks begin. Tracks that already started keep playing at their original speed. Check speech that crosses the edit. If you shorten the movie, the end of a track can be cut off.
8. Choose **Preview cut** to check the proposed sequence with effects and sound. Playback starts up to one second before the chapter. Separate captions appear as a browser track, keeping the MP4 clean. **Back to replacement** returns to the same settings. Closing the preview leaves the draft unchanged.
9. Choose **Replace footage** to apply all selected changes together. **Undo** restores the prior chapter, captions and audio timing in one step. Feedback for the replaced frames stays on the reviewed take and shows **Outside cut**. The original movie, approvals and shared links remain unchanged.

### Edit and preview the timeline

Drag a chapter to move it, or focus its thumbnail and press **Alt + Left/Right**. Drag a red edge of the selected chapter to trim a recording or change a card’s duration. With an edge focused, use **Left/Right** for one frame or **Shift + Left/Right** for ten frames.

Select a time on the ruler to jump to that frame. With the ruler focused, use **Left/Right** for a frame, **Shift + Left/Right** for one second and **Home/End** for the first or last frame. Zoom in for precise cuts. **Fit** returns to the overview. Short chapters keep a minimum width so the handles stay usable. A long sequence on a narrow screen may still scroll.

Choose **Split** or press **S** inside a recording. The frame under the playhead starts the second chapter. Splitting frames 5–24 at frame 13 gives you 5–12 and 13–24. Both chapters keep the source and mute setting. Rename the second chapter before sharing. If Fade or Wipe is selected, it applies at the new join too. Splitting requires a free chapter slot and at least one frame on each side. Title cards cannot be split.

In the source editor, **I** sets the first frame and **O** sets the last. Use **Ctrl + Z** to undo and **Ctrl + Shift + Z** or **Ctrl + Y** to redo. On Mac, use **⌘** in place of **Ctrl**. Text fields keep their usual typing shortcuts. **Shortcuts** below the timeline lists the controls.

Workspace keeps up to 100 edits while Assemble is open. Undo and redo update the saved draft. A new edit clears redo. Closing or reloading keeps your latest draft and [saved cuts](#save-and-compare-cuts) and clears the undo list. To revisit a rendered version, use **History → Edit assembly**.

Choose **Play all** to watch the sequence from the beginning with sound, cards and transitions. Workspace uses the local renderer to prepare a temporary MP4 up to 960 × 540 and 256 MiB. You can cancel while it prepares. Seek on the ruler during playback, then choose **Split** or **Edit clip** to work on the chapter at the playhead.

Replaying the same edit reuses the preview until the sequence changes or you leave Assemble. Previews stay out of History and leave approvals and shared links alone. **Create video** renders at the first recording’s resolution. Review that file before sharing.

### Change speed and freeze a frame

In [Assemble](http://127.0.0.1:4174/workspace#assemble), select a recording and choose **Speed** above the timeline. Choose 0.5×, 1×, 2×, 3× or 4×. To speed up just one step, split before and after it and change the middle clip. The original sound follows the picture while keeping its pitch.

1. Seek to a frame, then choose **Freeze** beside **Split**. Workspace adds two seconds without creating another chapter.
2. Enter the extra **Duration** in seconds. Workspace rounds to the nearest frame at 30 fps. A clip can have up to 12 freezes, each from one frame to 30 seconds.
3. Select the amber bar to change the duration or choose **Remove freeze**. Changing speed keeps each freeze at the same source frame for the same amount of time.
4. Use **Play trim** to check the edited recording and its sound. **Play all** includes the voiceover, music and transitions. Recheck the mix after changing the duration, especially if speech spans an edit.

**Freeze** pauses the picture, annotations, camera and original sound together. Voiceover and music continue. **Camera → Hold** keeps the framing steady while the recording continues.

The source controls still show the original frames. The timeline shows the edited duration. Faster speeds can skip short annotations. Extend them or freeze their source frame. Split at the start of a new playback frame, outside a freeze. Trimming away a freeze removes it. Use **Undo** to recover it.

### Keep tracks in sync with edits

Add captions, voiceover or music to see **Follow edits** beneath the timeline. All three options start off. Workspace remembers your choices for this project. Turning an option on affects future edits only.

- **Captions** move with chapters and adjust to speed, freezes and card duration. A line spanning two chapters can split when you move them apart or insert a chapter between them. Duplicating a chapter leaves its copy free of captions.
- Trimming or removing footage cuts the linked portions of lines. Workspace reports how many lines disappeared. **Undo** restores the footage and its timing changes together. Removing the last chapter leaves the tracks available for a new cut.
- **Voiceover start** and **Music start** move the beginning of each file with its frame. Removing that frame brings the start to the cut. A file already playing continues at its original speed. For a continuous soundtrack, leave **Music start** off.
- If a change leaves too few frames for the lines or exceeds a timing limit, Workspace warns you and keeps that track’s previous times. Use **Play all** to check the result.

### Edit captions and export subtitles

In [Assemble](http://127.0.0.1:4174/workspace#assemble), add a recording and choose **Captions**. The track covers the whole sequence, including cards and freezes. Caption times stay fixed unless you link them with **Follow edits** or adjust them during a replacement.

**Start from a script.** Write a line in **Narration & captions** for each scene before recording. Voice and captions can both be off. Finish your cut, open **Captions**, then choose **Preview lines** to review the text and start times. **Add 3 scene captions** adds the suggested lines in one undoable edit. The count changes with your cut. Workspace uses the version saved with each take, so you can keep working on the next draft.

Workspace times each line to the visible part of its scene, including trims, speed changes and freezes. Older takes use estimated times from step durations. A blank line leaves a gap. Workspace skips any scene that overlaps a caption you already have. Imported videos, supervised takes, masked copies, originals with privacy masks and takes with burned captions remain available for manual editing or subtitle import.

1. Choose **Add at playhead** in a gap. A new caption lasts up to three seconds. Type the line, then move forward. Inside an existing caption, **Split caption** starts a new line and keeps the original end time.
2. Drag the purple bar to move a caption or pull either edge to retime it. Select a line to jump to its start. Enter **Start** and **End** in seconds, or use **Start here** and **End here** to include the current frame. Workspace rounds to 30 fps. The numeric end time is the first instant after the caption disappears.
3. Choose a dark or light background or yellow lettering, a top or bottom position and a text size. These settings apply to the whole track. Use **Play all** to check the result with sound and transitions.
4. Leave **Burn captions into MP4** on for permanent captions. Turn it off for a clean video and download **SRT** or **VTT** separately. The files contain plain text and timing. The video and report include only captions burned into the visible range. Existing captions recorded into the source remain visible.

**Import** accepts a UTF-8 SRT or WebVTT file up to 1 MiB. It replaces the current track in one edit. Use **Undo** to recover the previous track. Import reads plain text and timing, ignoring WebVTT positioning and styling. Use up to 500 ordered, non-overlapping captions of up to 240 characters and three lines each. Workspace warns if the track extends past the end of the video.

Downloads from **Assemble → Captions** preserve the full editable track. Downloads from a finished take include only lines within that video and stop at its last frame. Both burned and separate captions support SRT and VTT downloads.

### Zoom in, hold and return to full view

Select a recording in [Assemble](http://127.0.0.1:4174/workspace#assemble) and open **Camera**. A keyframe saves the view at one source frame. Workspace moves smoothly between keyframes and holds the first and last views beyond them.

1. Move to the frame where the zoom should finish. Click a detail on the video to zoom to 2×. If you start after the first frame, Workspace adds a full view at the start of the clip. To delay the move, set **Full view** at the frame where it should begin.
2. Adjust **Zoom** from 1× to 3×. Drag the video to pan, or drag the red rectangle in the overview. Focus either view and use the arrow keys for one source pixel or **Shift** and an arrow for ten.
3. Move forward and choose **Hold** to copy the previous view. Move forward again and choose **Full view** to finish zooming out. To pan between two details, set a different center at the later frame.
4. Drag a green diamond below the clip to adjust timing, or enter an exact frame in the keyframe list. Select a diamond or its list entry to jump there. Use **Play trim** for the clip and **Play all** for the finished sequence.

Each recording clip can hold 24 keyframes. Trimming and splitting retain the path so motion continues through a cut. Dimmed entries outside the trim still count and can influence the visible movement. Remove individual keys or choose **Clear camera path** to start over. Undo restores the previous path.

**Annotate** shows the full source while paused. Annotations move with the picture, so check that the crop keeps important labels visible. Zoom magnifies the existing pixels. A camera move already recorded into the source remains part of that recording.

### Annotate a recording

In [Assemble](http://127.0.0.1:4174/workspace#assemble), select a recording and move the playhead to the frame where the annotation should appear. Choose **Annotate**, then **Text**, **Arrow**, **Callout** or **Highlight**. Each new annotation lasts three seconds or until the end of the clip, whichever comes first. You can add up to eight per recording clip. Title cards have their own text controls.

1. Drag the annotation on the video. Move the white handles to resize a highlight, aim an arrow or move a callout pin independently of its label. With the video canvas focused, press an arrow key to move one source pixel or hold **Shift** to move ten.
2. Adjust color and size in the panel. Text and callout labels accept up to 100 characters.
3. Drag the bar below the clip to move the annotation in time. Drag either edge to change its duration. For exact timing, enter the first and last source frames or choose **Start here** and **End here** at the playhead. Both frames are included. Select **Go to start** to find the annotation again.
4. Check **Play all** before choosing **Create video**. The MP4 includes the annotations without editing handles. The report includes the labels, positions and timing. Use **privacy masks** for sensitive details.

Annotations travel with their clip. A split gives each side an independent copy of any annotation that spans the cut. Trimming shortens annotations and removes those entirely outside the new range. Use **Undo** to recover them. Reopen a rendered version through **History → Edit assembly**.

### Mix recording audio, voiceover and music

Add a recording in [Assemble](http://127.0.0.1:4174/workspace#assemble), then choose **Audio mix** next to **Annotate**. A silent recording works too.

1. Use **Recording audio** to adjust the original sound across all clips. **Mute clip** under Chapters still silences that clip’s original sound.
2. Choose **Add** beside **Voiceover** or **Music**. Each accepts one local MP3, WAV or M4A file up to 128 MiB and one hour. Use **Replace** to keep your settings with a different file.
3. Set the volume, start time and fades in seconds. **Start at playhead** aligns the track with the selected frame. Starts are relative to the beginning of the sequence, so check them after reordering clips or adding a title. A track starting after the end is silent.
4. Voiceover plays once. Music starts at 20% volume with looping enabled, a half-second fade in and a one-second fade out. Disable **Loop music** for one pass. Fades apply once across the audible range, shortening proportionally if they overlap. Tracks stop at the end of the video.
5. Use **Play all** to hear the mixed preview. **Play trim** plays the source clip. Click a waveform to reopen the mix controls. Review the full export before sharing.

The mix is part of undo, redo and **History → Edit assembly**. Removing a track detaches it from the draft. Workspace keeps decoded audio on this computer for earlier edits, using about 11 MiB per minute per track. The project download excludes audio files. A shared assembly includes the rendered sound.

### Title cards and transitions

**Opening** inserts a title at the beginning. **Divider** inserts a numbered section after the selected chapter. **Closing** appends a final title. Edit the title, optional subtitle and duration in the preview. Each card is a silent chapter lasting 1–10 seconds. Its title appears in the MP4 and on the watch page. Reorder, duplicate or remove it like a clip.

Cards use the project brand or the built-in ItsaDemo! kit. Opening and closing text starts from the brand settings. Saved edits retain the original brand snapshot. After changing the project brand, choose **Use current project brand** to restyle the assembly while keeping your text.

**Between chapters** applies one transition to the sequence. **Cut** preserves every frame without an overlay. **Fade** fades through the brand background. **Wipe** sweeps the accent color across the frame. Effects cover up to nine frames on each side of a join. Workspace shortens them for short clips and uses a cut if either side has fewer than three frames. Audio and chapter times stay fixed. For evidence that needs to remain visible throughout, use **Cut**.

Choose **Preview** to see the transition between the two numbered boundary stills. Review the rendered MP4 to check motion and sound.

### Approve a recording

1. Choose **Open take → Review take**. Play the movie, check the outcome and look for private details.
2. Choose **Approve take** to pin the video for this project. This is available for completed local takes whose MP4 matches the report, including verified editing copies from Assemble. The browser verifies files up to 256 MiB. Samples, files opened only in Review and unverified recordings are ineligible.
3. Use **Approved take** in the editor to reopen it. A new attempt leaves the approval unchanged. To switch, review another take and choose **Replace approval**. Both videos stay in History. You can approve an earlier recording again or choose **Clear approval**.

Version names and approvals belong to the local browser’s project history. They stay out of portable project files and CLI exports. The first approval creates no viewing link. Replacing approval updates an existing approved link and embed after confirmation.

## Share a local recording

Open a completed Workspace take in **Review**. After the video hash matches, select **Share**. You can also manage both links from **History → Share**. Each project can have one link of each type.

| Link | What viewers see | What changes it |
| --- | --- | --- |
| Private review | One recording with timestamped notes, delivery to Workspace and JSON export | The selected take stays fixed. Revoke and recreate to share another take. The default lifetime is seven days. |
| Approved video | The approved movie in a standalone viewer or a responsive iframe | Replacing approval updates both at the same URLs. Clearing approval revokes the link and embed. The default lifetime is until revoked. |

1. Select the recording, choose a viewer title safe to share and set an expiration. Select **Create link**. For a review link, use **Save to history** in Review if you want the verified take available in the History picker later.
2. Choose **Open viewer** to test playback or **Copy link** to use another browser on this computer. For an approved video, paste **Copy embed** into a page served over HTTP from `localhost` or `127.0.0.1`. Keep the Workspace server running on the same port. This release is loopback only. Do not forward or expose it to the internet.
3. Reviewers can pause, add notes, enter an optional name and choose **Send to Workspace**. Until sent, drafts stay in that tab. **Export notes** saves a JSON copy of the tab’s notes without the viewing link. Other reviewers cannot read submitted notes through the link.
4. Use **Revoke link** to stop future requests. Deleting a project revokes both links. Expired and revoked URLs cannot be reused. Open viewers periodically recheck access. A viewer may already have saved or buffered the video.

Anyone with a working link on this machine can view the video. No sign-in is required. Keep links private. Review the entire video for personal details and credentials. The server stores access records under `web/.local/shares/`. Workspace stores the management keys in this browser’s local project history. Revoke links before clearing site data. Clearing site data by itself loses the controls and leaves server-side links active. Stopping the server suspends viewing until the server restarts.

### Share closed captions and a transcript

1. In **Assemble → Captions**, prepare the text and check the timing. Turn off **Burn captions into MP4** if you want viewers to be able to hide captions. Choose **Create video** and open the saved take in **Review → Share**.
2. Use **Preview lines** to check the text. Workspace uses the caption track saved with that assembly and includes only lines inside the finished video. Text sharing starts off for each link. Choose **Include closed captions and transcript** to share it with anyone who has that link. If the MP4 already has assembly captions burned in, **Include searchable transcript** adds just the text.
3. In the standalone viewer, choose **Transcript** to search and select a timestamped line to jump there. **Captions** toggles the separate track. Approved embeds use the browser’s caption controls.
4. In **History → Share**, you can add text to an existing link or choose **Stop sharing text**. The video link and review notes stay intact. Open viewers refresh periodically. Saved copies and text already visible in the MP4 remain available. Replacing the approved video clears its shared text. Review and share the replacement’s captions separately.

### Work through feedback

1. Open **History** to see which takes have open notes. Choose **Open take → Review take → Feedback**. This panel is available for a completed local take after the video hash matches. It refreshes every ten seconds while Review is open.
2. Choose a timestamp to pause at that moment. Filter by **Open** or **Resolved**. Resolve, reopen or delete notes individually. Reviewer names are optional and unverified. Feedback stays attached to this recording when a different take is approved.
3. **Import notes** accepts a JSON export with a matching review revision or video fingerprint. Importing the same notes again preserves their resolution status. **Export feedback** saves the list with timestamps and status. **My notes** remains a separate scratchpad in the current tab.

#### Edit the moment a reviewer flagged

1. In **Review take → Feedback**, choose **Edit here** on a note for a verified local assembly. This opens the source frame in Assemble. A different assembly draft requires confirmation before replacement. Returning to a revision of the same reviewed take resumes your edits.
2. The feedback panel shows the original review time and a button with the time in your current cut. Choose the button to return to the frame. Numbered timeline markers select notes. Click a grouped marker repeatedly to cycle through nearby notes. The arrows follow review order, and **Next open** skips resolved notes. Collapse **Feedback** to hide the markers.
3. Reorder, split, trim, freeze or change speed as usual. Notes follow their source frame. **Outside cut** means the frame is absent, including frames skipped at higher speeds. Duplicating a clip leaves the note on the original. Use **Undo** to recover a trimmed frame.
4. **Resolve** and **Reopen** update feedback on the reviewed video. Notes refresh every ten seconds and stay out of the export. Creating a video saves a new take. Check and approve the replacement when ready.

Only active private review links accept feedback. Each send handles up to 50 notes, each recording holds up to 250, and the text limit is 500 characters per note. Once sent or imported, notes are saved in `web/.local/takes/<id>/feedback.json`. Revoking a link or deleting a project leaves the take folder on disk. Delete sensitive notes in Workspace before removing the project.

## Reuse a brand

1. Open [Brands](http://127.0.0.1:4174/workspace#brands). Try the ItsaDemo! template, make a copy, or choose **New brand**. Choose a PNG logo and an optional separate mark. Use PNGs up to 3 MiB and 16 megapixels each. When no mark is set, the recorder uses the logo.
2. Review **Intro**, **Frame** and **Outro**. An empty intro title uses the current project name, limited to 70 characters. The recorder uses white title cards. The frame background applies to the embedded view. The still preview uses sample footage and approximates artwork placement and typography. Check the actual movie for transitions, camera moves and cropping.
3. **Save brand** updates the library. **Apply to project** also saves the brand and sets the current project's frame, zoom, highlight and caption switches. Voice retains its existing setting. You can override switches in Workspace. Editing or removing a library entry leaves previously applied snapshots intact. Choose the updated brand and apply it again to update a project. **Remove from scenario** detaches its brand and preserves the current switches.
4. For a branded recording, choose **Export script → Download ZIP**. Extract into a fresh directory, keeping `demo.json` and the adjacent brand folder together. For example, if you extract to `web/.local/tour/`, run these commands from the checkout root.

```powershell
node bin/itsademo.js validate web/.local/tour/demo.json
node bin/itsademo.js record web/.local/tour/demo.json --out web/.local/tour/movie.mp4
```

**Export brand** saves a reusable Workspace brand file with the artwork. Use **Import brand** in the brand library to edit it on another machine. **Save project file** includes the applied brand in an editable project. Use **Projects → Import project** to restore it. Neither Workspace file is a CLI input. Browser storage is local to this origin and clearing it removes the brand library. Keep exported copies of important work.

## Review a recording

Open [Review](http://127.0.0.1:4174/workspace#review) to try the included example. For your own take, open its Workspace project first. Drag the MP4 and CLI `.run.json` into Review or choose **Open files**. A failed run may have only a report. A video by itself can be played and annotated.

- **Script** matches the report’s source digest and step order against saved versions of the active project. **Video** checks the actual MP4 bytes against the output SHA-256. A match confirms agreement with the selected report. It says nothing about the trustworthiness of the report or whether the content is ready for publication.
- Pick a step to jump near the action in a matching video. The CLI measures elapsed time per action. Workspace scales those durations to the final movie. Edited footage, transitions and capture pauses can change the timing.
- Pause and leave timestamped notes. **Export notes** downloads a JSON file with note times in seconds. Export before switching files, reloading or leaving. Notes stay in memory until then.
- **Save to history** persists the result on a matched version. A verified video adds its fingerprint. The browser checks files up to 256 MiB in memory. Larger videos can play without verification. To log the status separately, open just the report.
- **Edit failed step** goes to the relevant target, URL or narration field. If the draft has changed, open the failing version as a copy. Review any side effects before retrying a run. Workspace never retries automatically.

See [Use your own AI](http://127.0.0.1:4174/your-ai) for a complete example. [The MCP service](../mcp/README.md) runs independently. The website works without it.

## Check the build

```powershell
node web/qa/smoke.mjs
node web/qa/record.mjs
node web/qa/record.mjs --failure
node web/qa/brands.mjs --record
node web/qa/local-takes.mjs
node web/qa/profiles.mjs
node web/qa/history.mjs
node web/qa/masks.mjs
node web/qa/import.mjs
node web/qa/timing.mjs
node web/qa/captions.mjs
node web/qa/scene-captions.mjs
node web/qa/camera.mjs
node web/qa/annotations.mjs
node web/qa/audio.mjs
node web/qa/assembly.mjs
node web/qa/replacement.mjs
node web/qa/replacement-timing.mjs
node web/qa/follow-edits.mjs
node web/qa/saved-cuts.mjs
node web/qa/saved-export.mjs
node web/qa/backup.mjs
node web/qa/cut-playback.mjs
node web/qa/chapter-reuse.mjs
node web/qa/chapter-selection.mjs
node web/qa/assembly-example.mjs
node web/qa/sharing.mjs
node web/qa/shared-captions.mjs
node web/qa/edit-feedback.mjs
node --test test/supervise.test.js test/window-choice.test.js
```

The smoke check uses Chrome at desktop and phone widths, runs every presentation switch combination through the current CLI loader, and saves screenshots and a test export under `web/.local/`. The recording check edits the sample in a fresh browser, downloads it, checks it against the expected script, and records the fixture via the CLI. It checks both the movie and the completed steps in the evidence. Both tests start their own temporary loopback server. They use no accounts.

To refresh the homepage movie, run `node web/qa/record.mjs --original`, inspect the generated MP4, and copy only that movie to `web/public/showcase.mp4`. Update `public/sample-review.mjs` with only the fictional example’s step names, actions, statuses, durations and output identity. The temporary server URL in test exports expires after each test. Never ship raw run evidence or local browser state.

The recording check also tests a modified MP4, timestamped note export and saving a verified result. Add `--failure` to deliberately exercise a missing heading in the local gallery and verify that correcting an earlier version preserves later edits.

The brand check exercises local PNG uploads, saved snapshots, portable imports and the ZIP handoff. It uses Windows tar or unzip on other systems and verifies the extracted assets against the originals. Its optional `--record` flag runs the branded fixture through the CLI.

The local takes check drives the Record button in a fresh Chrome context. It checks rejection of invalid requests, records a branded sample, reloads during capture, verifies downloads and review, reopens the result, stops a second take and tests a failed assertion on a third. All three use the fictional local gallery.

The history check records two takes of the local gallery. It checks that an older rerun preserves the draft, that the selected approval survives a reload and that modified reports and videos are detected. It also checks external action preflight with the external recording request intercepted before launch.

The masks check draws on a local sample, verifies plan validation and persistence, and samples pixels in every output frame across the selected boundaries. It checks the original digest, review link, approval, viewer replacement and preservation of covered pixels after assembly.

The annotations check tests all four tools, including overlapping marks and a single-frame callout. It exercises canvas and timeline controls, splitting, undo, copying and mobile layout, then measures highlight placement in the preview and final video.

The timing check compares rendered frames to their source at every speed and tests pauses on skipped, consecutive and final frames. It measures audio pitch, silence and chapter starts. Browser checks cover timeline seeking, splitting, undo, trim preview, full preview, export and History. It saves a silent Forma example under `web/.local/`.

The captions check round-trips SRT and WebVTT files, tests malformed input, and examines every frame of a clip with gaps, adjacent cues and a single-frame caption. It checks both positions, disabled output, timeline gestures, editing, mobile layout, preview, export and History.

The scene captions check records Forma, changes the working draft and verifies that the caption suggestions use the recorded version. It checks older timing data, split scenes, cards, trims, freezes, speed, undo and preservation of existing edits before exporting a verified MP4 and both subtitle files.

The camera check measures position and size across 90 frames including a split during a pan. It checks portrait framing, editing gestures, mobile layout and History restoration. It compares an annotated target in preview and export and saves a silent Forma sample under `web/.local/`.

The assembly check generates synthetic clips of different sizes, verifies frame colors, transition boundaries, chapter offsets, audio and silence, and tests invalid inputs. It compares preview frames and decoded audio with the export, exercises pointer and keyboard edits, checks preview reuse and invalidation, and covers branded cards, version restoration, reload, mobile layout, approval and chapter navigation in a separate viewer. The assembly example records the bundled Forma walkthrough through Workspace, previews it and exports a branded MP4 and report under `web/.local/`.

The sharing check records two local takes, embeds the approved video on a second loopback server and tests playback from separate browser contexts. It covers explicit note submission, duplicate requests, review file matching, resolution, timestamp seeking, approval replacement, browser storage conflicts, expiration, revocation, project deletion and restarting the server.

The shared captions check tests clean and burned assemblies, opt-in text, preview and clipping, literal search, native playback, mobile layout, note delivery after removal, embeds, stale edits, replacement and revocation.

The feedback editing check submits notes from a separate viewer and tests the jump into Assemble, draft protection, source frame mapping, marker navigation, resolution, mobile layout, reload and a fresh export without changing the review link.

The profiles check uses an isolated Chrome profile and a fictional HTTPS page supplied by Playwright. It tests a sign-in handoff with a local marker and reopens that profile through the recorder. On Windows it also replays simulated panel events and a sample movie to exercise Workspace review, recovery and discard. The controller tests check native window selection and pause behavior. These tests never sign in to a live provider.

The guide uses `web/public/guide.mp4`, a separate recording of the captioned download. After refreshing the sample, record the guide download again, check the three scene offsets in `your-ai.html`, and refresh the three thumbnail frames from the sample. The web server serves a fixed set of files and borrows the repository logo, favicon and installed fonts. No web build, new web dependencies, accounts or hosted services are required.
