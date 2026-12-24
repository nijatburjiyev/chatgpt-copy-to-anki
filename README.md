# ChatGPT Copy to Anki

Turn the part of a ChatGPT answer you want to remember into an Anki flashcard. Highlight the explanation, open **Anki**, click **Copy selection**, and paste it into Anki. You choose the question and how much of the answer to keep.

*This demo shows the previous panel. In v8.1.0, click the floating **Anki** button to open the controls.*

![Demo of copying mathematical formulas from ChatGPT into Anki](./assets/demo.gif)

If you’ve ever pasted a formula into Anki and seen the same equation twice, or had a tidy list turn into one long paragraph, you know how much time it can take to fix a single card. ChatGPT Copy to Anki helps you keep the parts that make an explanation easy to study.

[Set up the tool](#set-up-the-tool) · [Make your first card](#make-your-first-card) · [Troubleshooting](#troubleshooting)

## What can I copy?

| In a ChatGPT answer | On your Anki card |
| --- | --- |
| Headings, bold text, and lists | Editable text that keeps the structure of the explanation |
| Mathematical formulas | When the original formula is available, the tool converts it into text that Anki displays as math using MathJax |
| Tables | Rows and columns that keep related ideas together |
| Code examples | Code blocks that preserve line breaks and indentation |
| Photos and diagrams | Static images that Anki can save with your card when the browser can read them |
| Interactive graphs, sliders, and calculators | Some may copy as a still image or a value. The controls won’t work on the card. |

Anki uses its own fonts, colors, and spacing, so a card may look different from the original answer.

**Tip for graphs:** Move the slider to the point you want to study. Take a screenshot that includes the axis labels and values. Paste it below the explanation in Anki. You can also put two screenshots side by side in your study material to compare different settings.

## Set up the tool

You’ll need Google Chrome and [Anki Desktop](https://apps.ankiweb.net/) on a computer. Setup has two parts. A small browser script adds the copy buttons to ChatGPT. A starter deck tells Anki how to display the copied material.

### 1. Add the copy buttons to ChatGPT

1. Install [Tampermonkey for Chrome](https://www.tampermonkey.net/). This extension runs the browser script, also called a *userscript*.
2. Follow Tampermonkey’s permission prompts. If Chrome shows **Allow User Scripts** in the extension’s settings, turn it on.
3. [Open the userscript on GitHub](./copy-for-anki.user.js), click **Raw**, and choose **Install** if Tampermonkey prompts you.
4. Reload [ChatGPT](https://chatgpt.com/). Click the floating **Anki** button. Open **•••** to check that the version is **8.1.0**.

**Seeing a page of code instead?** Copy the entire script. Open Tampermonkey, choose **Create a new script**, replace the sample text with the code you copied, and save. Reload ChatGPT.

### 2. Add the card layout to Anki

1. [Open the starter deck on GitHub](./Copy-for-Anki-Starter.apkg) and choose **Download raw file**. If you downloaded the project as a ZIP, unzip it and use the included `Copy-for-Anki-Starter.apkg` file.
2. In Anki Desktop, choose **File → Import**, select the file, and confirm the import.
3. Open **Copy for Anki Starter** to see the example card.

The import adds a **note type** called **Copy for Anki • Rich Text**. A note type controls which fields you fill in and how they appear during review. You can use this one in any deck. Your existing **Basic** cards keep their layout.

You don’t need to edit any templates or install an Anki add-on.

## Make your first card

Suppose ChatGPT explains the area of a circle. You want to remember the formula and what the letter *r* means.

| Field | Example |
| --- | --- |
| **Front** | How do you calculate the area of a circle? |
| **Back** | $A = \pi r^2$, where $r$ is the radius. |

1. In Anki, click **Add**. Set **Type** to **Copy for Anki • Rich Text** and choose your study deck.
2. Write your question in **Front**.
3. In ChatGPT, highlight the formula and the sentence explaining the radius. Click **Anki → Copy selection**. To copy the whole answer, open **Whole response**, choose the answer, and click **Copy response**.
4. Click **Back** in Anki and paste with **Ctrl+V** on Windows or Linux, or **Cmd+V** on Mac.
5. Check the result, remove anything you don’t need, and click **Add**. Review the card once to check the formula and any images.

You can keep editing the text after you paste. For a long explanation, try making one short card for each idea.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| The Anki button is missing | Check that Tampermonkey and the script are enabled for ChatGPT. Reload the tab. |
| Everything pastes as plain text | Use the panel’s **Copy selection** button. Paste without Shift. Check whether Anki’s [paste preferences](https://docs.ankiweb.net/editing.html) strip formatting. |
| I see “Copied without syntax colors” | The code was copied with its indentation. You can paste it as usual. |
| A formula looks like code | Check the card in review. Anki uses [MathJax](https://docs.ankiweb.net/math.html) to display formulas. If the original formula was unavailable, paste a screenshot. |
| An image is missing or copying fails | Wait for the image to load and try again. If the browser blocks access, copy the text separately and paste a screenshot. |
| Images are missing on your phone | [Sync Anki](https://docs.ankiweb.net/syncing.html) on both devices and let media finish downloading before reviewing offline. |

## Compatibility and permissions

The script runs on ChatGPT pages. It uses Highlight.js for code formatting and html2canvas for some visual captures. Tampermonkey loads these libraries from jsDelivr. You can [read the script](./copy-for-anki.user.js) before installing it.

The starter deck was tested with Anki Desktop 25.9.4. The layout was also checked at a phone-sized width. Review on physical iPhone and Android devices has not been verified. The browser script and the Anki note type are updated separately.
