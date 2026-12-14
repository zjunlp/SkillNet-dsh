<div align="center">
  <a name="top"></a>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-header-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-header-light.png">
    <img src="./docs/assets/skillnet-header-light.png" width="720" alt="">
  </picture>

  <h1>SkillNet for DeepSeek Harness</h1>
  <p>Discover agent skills, see how they work together, and use them in chat.</p>
  <p>
    <a href="#quick-start"><strong>Install in DSH</strong></a> ·
    <a href="#demo">Watch the demo</a> ·
    <a href="./README_zh.md" lang="zh-Hans">简体中文</a>
  </p>
  <p>
    <a href="https://www.npmjs.com/package/skillnet-dsh"><img src="https://img.shields.io/npm/v/skillnet-dsh?style=flat&amp;color=0B7564" alt="npm package version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-606B78?style=flat" alt="MIT license"></a>
  </p>
</div>

<a name="quick-start"></a>
<a name="install-via-dsh"></a>

## Quick start

**Requirements** · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `>=0.2.2-rc.1 <0.3.0` · Python 3.10+ (or `uv` to provision it)

1. In DeepSeek Harness, open **Plugins → Add plugin** and enter `skillnet-dsh`.
2. Enable the plugin and open **SkillNet** from the sidebar.
3. If the setup wizard appears, choose a package index and click **Start setup**. Once SkillNet is ready, open **Discover** to find and preview a skill.

<details>
<summary>Setup, language, and updates</summary>

- **Python setup.** If the wizard cannot find Python or `uv`, install Python 3.10+ and click **Check again**. If downloads are slow, choose **China mirror** or open **Installation log** to see what failed.
- **Language and theme.** SkillNet follows the DSH theme and language by default. To change the plugin language separately, open **Settings → Plugin language** and choose **English**, **Chinese**, or **Follow DSH**.
- **Update.** If you installed by package name, open **Settings → Plugin version → Check for updates**. After a compatible update is installed, quit and reopen DSH. For an installation from a local directory, update its files and restart DSH.

</details>

<a name="demo"></a>

## See SkillNet in action

https://github.com/user-attachments/assets/c2f7f80f-fb9a-4fd9-a36d-08e159155e82

[Download the original video](https://github.com/zjunlp/SkillNet-dsh/releases/download/v0.8.0/skillnet-dsh-demo-en.mp4)

<a name="workspace"></a>
<a name="workflows"></a>

## From raw data to a monthly report

An agent skill is a reusable set of instructions in a `SKILL.md` file, with optional scripts and reference files.

### Find skills and set up a library

In **Discover → Semantic**, try “Check a spreadsheet for missing fields and outliers.” Open a result to inspect its files and any published evaluation. Click **Install** and choose where to save it. In **My library**, you can use your personal DSH skills, create a project library, or connect an existing folder.

### See which skills work together

In the sample reporting library below, `report-check` checks the source data, then `weekly-notes` prepares a weekly summary. Select the connection to see when to use the pair and jump to the lines in `SKILL.md` that explain it. To make a graph for your own library, choose **Build graph** and connect an [embedding service](#models-and-configuration).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/en/skill-graph-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/en/skill-graph-light.png">
  <img src="./docs/screenshots/en/skill-graph-light.png" alt="Skill graph with a selected connection from report-check to weekly-notes and its source references">
</picture>

### Use the skills in chat

> Use my reporting library to check the source reports and summarize this month’s updates by topic.

For this monthly report, DSH paired `report-check` with `monthly-notes`. The card shows that both skills loaded.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/en/chat-routing-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/en/chat-routing-light.png">
  <img src="./docs/screenshots/en/chat-routing-light.png" alt="SkillNet routing card in a DSH conversation showing two loaded skills, report-check and monthly-notes">
</picture>

Automatic selection works even before you build a graph. To pick a specific skill, click **Choose SkillNet skills** beside the chat input, search across your libraries, and add it to your draft.

### Turn the conversation into a skill

Need the same report next month? Open **Create → DSH conversation** and select the chat to generate a `SKILL.md` draft. Edit it, evaluate it, and install it in your library. You can also start from a task description, task log, document, or GitHub repository.

<details>
<summary>Evaluate, restore, and update skills</summary>

- **Evaluate.** Review safety, completeness, executability, cost awareness, and maintainability. Use **Batch evaluation** to evaluate a whole library.
- **Restore.** Go to **Manage → Removed skills** to restore an uninstalled skill.
- **Update the graph.** Use **Update graph** after changing your library. Open the build history to view progress or resume an interrupted build.

</details>

<a name="models-and-configuration"></a>
<a name="architecture"></a>
<a name="faq"></a>

## Models and configuration

SkillNet reuses the DSH model for creation, evaluation, and chat routing by default. Start with **Discover** or the chat picker, which work without configuring a model in SkillNet. To build a relationship graph, connect an OpenAI Embeddings-compatible service in **Settings → Embedding model**.

<details>
<summary>Which features use models?</summary>

| Task | Default model | Embedding service |
| --- | --- | --- |
| Browse, search, preview, install, or pick a skill | No chat model | Public semantic search uses the catalog service |
| Build or update a graph | DSH default or selected conversation model | Required |
| Create or evaluate a skill | DSH default or selected conversation model | None |
| Route skills with a graph | Current DSH conversation model | Required for graph retrieval |
| Route skills without a graph or across libraries | Current DSH conversation model matches skill descriptions | None |

In **Settings → Advanced settings**, you can use an OpenAI Chat Completions-compatible endpoint for analysis, creation, and evaluation, or a DeepSeek Messages endpoint for routing. DSH stores API keys in its credential service. For catalog download issues, use the network diagnostics in **Settings** or configure a GitHub mirror or token under **Advanced settings**.

</details>

<a name="repository-layout"></a>
<a name="build-from-source"></a>

## Contribute

<details>
<summary>Build and verify locally</summary>

Use Node.js 22.19+ and Python 3.10+ in an active virtual environment.

```sh
npm ci
python -m pip install -r requirements.txt
npm run typecheck
npm run build
npm run check
npm test
python -m unittest discover -s test -p '*_test.py'
```

Add the built checkout by absolute path in **DSH → Plugins → Add plugin**. To reuse an existing interpreter, install the pinned dependencies from [requirements.txt](./requirements.txt) and set `DSH_SKILLNET_PYTHON` before starting DSH.

The React panel and chat integrations start at [client/entry.tsx](./client/entry.tsx). The Cordis plugin registers its services and tools in [src/index.js](./src/index.js), and [python/worker.py](./python/worker.py) calls the SkillNet SDK. After editing `client/`, rebuild and include `src/panel.js` in the commit.

On Windows, `npm run capture:showcase` refreshes the two README screenshots in both languages and themes using DSH Desktop, Playwright, Chromium, and a temporary profile with sample skills.

</details>

[Report an issue](https://github.com/zjunlp/SkillNet-dsh/issues) · [View releases](https://github.com/zjunlp/SkillNet-dsh/releases)

---

Part of the ZJUNLP SkillNet project. [SkillNet](https://github.com/zjunlp/SkillNet) · [Python SDK](https://pypi.org/project/skillnet-ai/) · [Public catalog](https://skillnet.openkg.cn/resources) · [Paper](https://arxiv.org/abs/2603.04448)

<a name="citation"></a>
<details>
<summary>Cite SkillNet</summary>

```bibtex
@article{liang2026skillnet,
  title={{SkillNet}: Create, Evaluate, and Connect {AI} Skills},
  author={Liang, Yuan and Zhong, Ruobin and Xu, Haoming and Jiang, Chen and Zhong, Yi and Fang, Runnan and Gu, Jia-Chen and Deng, Shumin and Yao, Yunzhi and Wang, Mengru and others},
  journal={arXiv preprint arXiv:2603.04448},
  year={2026}
}
```

</details>

<a name="license"></a>

[MIT License](./LICENSE) · [Third-party notices](./NOTICE) · <a href="#top">Back to top</a>
