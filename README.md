# ChatGPT Copy to Anki

This userscript adds a small **Anki** panel to ChatGPT. It helps you copy part of an answer or a full response and paste it into a flashcard you create in Anki.

ChatGPT and Anki display content differently. Ordinary copy and paste can break formulas, flatten lists, or lose code indentation. The script prepares the content for Anki before copying it to your clipboard.

**You write the question, paste the answer, and save the card.** The script does not generate, import, or manage flashcards.

## Setup

1. Install [Tampermonkey](https://www.tampermonkey.net/) in Chrome and follow its permission prompts.
2. Open the [userscript](./copy-for-anki.user.js), click **Raw**, and confirm **Install** in Tampermonkey. Reload [ChatGPT](https://chatgpt.com/).
3. For the included card layout, download the [starter deck](./Copy-for-Anki-Starter.apkg) and open it in [Anki Desktop](https://apps.ankiweb.net/) using **File → Import**. This adds the **Copy for Anki • Rich Text** note type and one sample card.

## Copy an answer

1. In Anki, click **Add**, choose your deck and note type, and write your question in **Front**.
2. In ChatGPT, highlight the part you want and click **Anki → Copy selection**. For a full answer, choose **Anki → Whole response**, select the answer, and click **Copy response**.
3. Paste into **Back** with **Ctrl+V** or **Cmd+V**. Check the result and click **Add** to save.

## What carries over?

The script helps preserve headings, lists, tables, formulas, code blocks, and static images. Colors and spacing may differ. Some images may be unavailable.

Interactive graphs and sliders won’t work inside the card. To save a specific view, take a screenshot and paste it into Anki.

## Demo

This recording shows an earlier version of the panel. In the current version, click the floating **Anki** button to open it.

![Copying mathematical formulas from ChatGPT into Anki](./assets/demo.gif)
