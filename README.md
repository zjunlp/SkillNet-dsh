<a id="top"></a>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-logo-light.png">
    <img src="./docs/assets/skillnet-logo-light.png" width="260" alt="SkillNet for DeepSeek Harness">
  </picture>

  <h1>SkillNet for DeepSeek Harness</h1>

  <p><b>English</b>　·　<a href="./README_zh.md" lang="zh-CN">简体中文</a></p>

  <p>
    <b>Find skills, see how they fit together, and use them in DeepSeek Harness. Turn your own workflows into skills you can reuse.</b>
  </p>

  <p>
    <a href="https://www.npmjs.com/package/skillnet-dsh/v/0.8.0"><img src="https://img.shields.io/badge/npm-0.8.0-078b6b?logo=npm&logoColor=white" alt="skillnet-dsh 0.8.0 on npm"></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-0.2.2--rc.5-1d7660" alt="DeepSeek Harness 0.2.2-rc.5"></a>
    <a href="https://pypi.org/project/skillnet-ai/"><img src="https://img.shields.io/badge/skillnet--ai-0.1.5-223744?logo=pypi&logoColor=white" alt="skillnet-ai 0.1.5"></a>
    <a href="https://arxiv.org/abs/2603.04448"><img src="https://img.shields.io/badge/arXiv-2603.04448-b31b1b?logo=arxiv&logoColor=white" alt="arXiv 2603.04448"></a>
    <a href="https://github.com/zjunlp/SkillNet-dsh/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License: MIT"></a>
    <br>
    <img src="https://img.shields.io/badge/Node.js-22.19%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.19+">
    <img src="https://img.shields.io/badge/React%2019-61DAFB?logo=react&logoColor=black" alt="React 19">
    <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
    <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+">
    <img src="https://img.shields.io/badge/Cordis-Plugin-4e7388" alt="Cordis Plugin">
  </p>

  <p>
    <a href="#quick-start">Quick Start</a> ·
    <a href="#workspace">Skill Workspace</a> ·
    <a href="http://skillnet.openkg.cn/">Website</a> ·
    <a href="https://www.npmjs.com/package/skillnet-dsh">npm</a> ·
    <a href="https://arxiv.org/abs/2603.04448">Paper</a>
  </p>

  <p>
    <b>SkillNet for DeepSeek Harness</b> (<code>skillnet-dsh</code>) is the DeepSeek Harness desktop plugin in the ZJUNLP <a href="https://github.com/zjunlp/SkillNet"><b>SkillNet</b></a> project family, built on <a href="https://pypi.org/project/skillnet-ai/"><code>skillnet-ai</code></a> and the <a href="https://arxiv.org/abs/2603.04448">SkillNet</a> framework.
  </p>
  <a href="https://github.com/zjunlp/SkillNet-dsh/releases/download/v0.8.0/skillnet-dsh-demo-en.mp4">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/demo-en-dark.jpg">
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/demo-en-light.jpg">
      <img src="./docs/assets/demo-en-light.jpg" width="100%" alt="Download the SkillNet for DeepSeek Harness demo in English">
    </picture>
  </a>
</div>

<details>
<summary><b>📑 Table of contents</b></summary>

- [📢 News](#news)
- [🎯 Why SkillNet for DSH](#why)
- [🚀 Quick Start](#quick-start)
- [🧠 Skill Workspace](#workspace)
- [💬 Common Workflows](#workflows)
- [🏗️ How It Works](#architecture)
- [📦 Repository Layout](#repository-layout)
- [❓ FAQ](#faq)
- [🗺️ Roadmap](#roadmap)
- [📄 Citation](#citation)
- [🔗 Related Projects](#related-projects)
- [🙏 Acknowledgements](#acknowledgements)
- [⚖️ License](#license)

</details>

---

<span id="news"></span>

## 📢 News

- **[2026-11]** 🎉 **v0.5.0** — initial public release of SkillNet for DeepSeek Harness.

---

<span id="why"></span>

## 🎯 Why SkillNet for DSH

With a handful of `SKILL.md` files, you probably know what each one does. With hundreds spread across projects, even a simple request raises questions. Which skills are already installed? Which ones work well together? Can you save what worked in this chat and use it again next week?

- 🗂️ **Organize your libraries.** SkillNet opens your personal DSH skills folder as **My library**. Create separate libraries for different projects, link existing folders, or reconnect a folder after moving it.
- 🕸️ **See how skills connect.** Follow an arrow to a skill you can use next (`compose_with`), or a line to one that does similar work (`similar_to`). Select a link to see the exact lines in `SKILL.md` that explain it.
- 🧭 **Choose skills in chat.** Describe the task and let SkillNet find a match in one or more libraries. Already know which skill you want? Add it to your draft with the quick picker.
- 🔎 **Find public skills.** Browse the official catalog by stars, search by keyword, or describe what you need. Read `SKILL.md`, scripts, and ratings before you install. You can restore removed skills later.
- ✍️ **Turn a workflow into a skill.** Start with a prompt, chat, task log, document, or GitHub repository. Edit the draft and check its safety, completeness, executability, cost awareness, and maintainability.
- 🔌 **Use your DSH model.** Choose the default model or the model from an existing chat without adding another chat API key. You can also configure OpenAI-compatible or DeepSeek Messages endpoints by task.
- 🎨 **Work in English or Simplified Chinese.** SkillNet follows the DSH theme and language by default. You can choose a different language for the plugin in **Settings**. DSH stores your keys in its credential service.

<h5 align="center">⭐ If SkillNet for DeepSeek Harness helps your workflow, a star helps more developers find it.</h5>

---

<span id="quick-start"></span>

## 🚀 Quick Start

> [!IMPORTANT]
> Requires a **DeepSeek Harness** version satisfying `>=0.2.2-rc.1 <0.3.0` and **`Python 3.10+`** (or `uv` to provision the runtime). Building from source also requires **`Node.js >=22.19`**.

| Path | Setup | Best for |
| :--- | :--- | :--- |
| 📦 **[DSH Plugin Manager](#install-via-dsh)** *(Recommended)* | Install `skillnet-dsh` inside DSH | Everyday use, guided runtime setup, and in-app updates |
| 🐍 **[Existing Python env](#build-from-source)** | Set `DSH_SKILLNET_PYTHON` before starting DSH | Reusing a pre-configured `skillnet-ai[ui,graph,dsh]==0.1.5` interpreter |
| 🛠️ **[Local source checkout](#build-from-source)** | `npm ci && npm run build && npm pack` | Contributing, testing, or modifying the plugin locally |

<span id="install-via-dsh"></span>

### 📦 Install via DSH Plugin Manager

1. In DeepSeek Harness, open **Plugins → Add plugin** and enter `skillnet-dsh` (or the absolute path to a local built checkout).
2. Enable the plugin and open **SkillNet** from the sidebar.
3. On first launch, SkillNet detects Python and tries to load the SDK and its required components. If the wizard offers **Start setup**, choose a package index and select that button. If it reports that Python is missing, install Python 3.10 or later and select **Check again**.

**Switch the plugin language.** Open **SkillNet → Settings → Plugin language**. Choose **English** or **Chinese** to set the plugin language independently, or **Follow DSH** (the default) to match the desktop app. With a Chinese interface, choose **设置 → 插件语言 → 英文** to switch to English. The change takes effect immediately and persists after restart.

New tasks use the language selected when they start. Existing tasks, saved results, skill files, and drafts keep their original language. To generate graph descriptions in the new language, select **Update graph**.

**Updating an installed plugin.** If you installed by package name, open **Settings → Plugin version** in SkillNet and select **Check for updates**. When a compatible release is available, select **Update now**, then quit and reopen DSH after the update finishes. For a local directory installation, update the plugin files in that directory and restart DSH.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/setup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/setup-light.png">
    <img src="./docs/screenshots/v07/en/setup-light.png" width="460" alt="First-run SkillNet runtime setup wizard">
  </picture>
</div>

> [!TIP]
> If dependency installation is slow on your network, switch to **China mirror** in the setup wizard, inspect **Installation log** for proxy details, or point `DSH_SKILLNET_PYTHON` to an existing environment.

<span id="build-from-source"></span>

### 🛠️ Build from source or reuse an existing Python environment

<details>
<summary><b>Commands for source builds and custom Python interpreters</b></summary>

```sh
git clone https://github.com/zjunlp/SkillNet-dsh.git
cd SkillNet-dsh
npm ci
npm run build
npm pack
```

Add either the built repository root or the extracted `package/` directory from the generated `.tgz` archive in **DSH → Plugins → Add plugin**.

To skip the managed virtual environment and reuse an existing Python interpreter containing `skillnet-ai[ui,graph,dsh]==0.1.5`, set `DSH_SKILLNET_PYTHON` to that interpreter path before launching DSH.

</details>

---

<span id="workspace"></span>

## 🧠 Skill Workspace

SkillNet integrates directly into the DSH sidebar with four main views plus native chat composer and tool-card extensions:

| Surface | What it does |
| :--- | :--- |
| **My library** | Manage personal, standalone, and linked skill folders; inspect `SKILL.md`; build and explore relationship graphs; run single or batch evaluations; check 30-day usage. |
| **Discover** | Browse the official SkillNet catalog by stars or search by keyword / semantic intent; preview package contents and catalog ratings; install to any library or restore removed skills. |
| **Create** | Generate editable `SKILL.md` drafts from prompts, DSH conversations, task logs, documents, or GitHub repos; reopen saved records to refine, evaluate, or install. |
| **Settings** | Choose the plugin language and configure embedding endpoints, network/quota diagnostics, GitHub mirrors/tokens, and optional per-task custom model endpoints. |
| **Chat Integration** | Automatic single-library and cross-library routing (`skillnet_route`) with interactive result cards, plus a cross-library quick skill picker beside the chat composer. |

### 1. Organize Local Skills & Relationship Graphs

On first launch, SkillNet connects to your DSH personal skill folder (**My library**). Under **Manage**, you can create standalone libraries by domain or link existing local folders. If a folder is renamed or moved, click the link icon next to the directory notice to reconnect it (for managed libraries, keep the parent folder's library manifest intact).

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/library-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/library-light.png">
    <img src="./docs/screenshots/v07/en/library-light.png" width="100%" alt="SkillNet My Library and interactive skill relationship graph">
  </picture>
</div>

- **Explore the graph.** Select **Build graph** or **Update graph**. On the first run, enter the base URL and model name for an OpenAI Embeddings-compatible service. SkillNet tests the connection, saves your settings, and continues the build. View skills one or two hops away, or switch to the table. Select a link to see how the skills work together, then click a line number such as `L5` or `L7` to open the source in `SKILL.md`.
- **Track and resume builds.** The graph builds in the background. You can follow all four stages and see how many requests run at once. If you cancel a build, reopen it in **Build history** to resume from the last saved step.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/relation-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/relation-light.png">
    <img src="./docs/screenshots/v07/en/relation-light.png" width="100%" alt="Relationship inspector with scenario evidence and SKILL.md line links">
  </picture>
</div>

*Select a node or edge to review its capability profile, usage scenarios, and exact `SKILL.md` line citations.*

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/build-monitor-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/build-monitor-light.png">
        <img src="./docs/screenshots/v07/en/build-monitor-light.png" width="100%" alt="Live graph build progress monitor">
      </picture>
      <br><b>Build progress</b><br>Live stage status, cache reuse, and adaptive concurrency
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/build-history-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/build-history-light.png">
        <img src="./docs/screenshots/v07/en/build-history-light.png" width="100%" alt="Resumable graph build history">
      </picture>
      <br><b>Build history</b><br>Per-run timings and resume from saved progress after cancellation
    </td>
  </tr>
</table>

### 2. Auto-Routing & Quick Selection in Chat

- **Automatic routing** is on by default. You can turn it off in the top bar. Name a library in chat or let SkillNet choose one. If the library has a graph, SkillNet follows links to find similar or complementary skills before the model makes its selection. Ask for skills from multiple libraries and the model reads the current descriptions in each one. A chat card shows which skills it picked, where they came from, why they fit, and whether they loaded.
- **Quick picker.** Use the picker beside the chat input to search all connected libraries and attach a skill to your draft. The files stay in their original folder.

<table align="center">
  <tr>
    <td width="58%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/route-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/route-light.png">
        <img src="./docs/screenshots/v07/en/route-light.png" width="100%" alt="In-chat SkillNet routing result card">
      </picture>
      <br><b>In-chat routing card</b><br>Matched skills, source libraries, rationales, and load states
    </td>
    <td width="42%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/quick-picker-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/quick-picker-light.png">
        <img src="./docs/screenshots/v07/en/quick-picker-light.png" width="100%" alt="Cross-library quick skill picker in chat composer">
      </picture>
      <br><b>Quick skill picker</b><br>Filter across libraries and attach directly to your draft
    </td>
  </tr>
</table>

### 3. Discover, Preview & Restore Public Skills

Open **Discover** to browse the official SkillNet catalog. By default, repositories with the most stars appear first.

- **Keyword search.** Enter a skill name or a search term. Results are sorted by relevance. You can also sort by stars or most recent update.
- **Semantic search.** Describe your task to find up to 100 matches. The default similarity threshold is `0.70`. SkillNet shows 18 results per page in all three views.
- **Preview, install, and restore.** Click **View** to read formatted instructions, raw `SKILL.md`, bundled scripts, and existing catalog evaluations. Click **Install**, choose a target library, and select **Confirm installation**. Ordinary preview caches expire automatically after 7 days of inactivity. Uninstalled skills can be restored from **Manage → Removed skills**.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/discover-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/discover-light.png">
    <img src="./docs/screenshots/v07/en/discover-light.png" width="100%" alt="Discover public skills from the official SkillNet catalog">
  </picture>
</div>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/package-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/package-light.png">
    <img src="./docs/screenshots/v07/en/package-light.png" width="75%" alt="Preview skill instructions, bundled files, and evaluation before installation">
  </picture>
</div>

### 4. Author New Skills & Quality Evaluation

- **Create a draft.** Open **Create** to generate structured `SKILL.md` drafts from a **Task description**, **DSH conversation**, **task log**, **document** (`Markdown` / `TXT` / `DOCX` / `PPTX` / `PDF`), or **GitHub repository**. Edit the draft directly inside the modal and reopen the same creation record later to keep refining, evaluating, or installing it. If another window has saved changes, copy your edits, reopen the draft, and merge them.
- **Check quality.** Select **Evaluate draft**, evaluate an installed skill, or run **Batch evaluation** for an entire library. Reports grade *Safety*, *Completeness*, *Executability*, *Cost Awareness*, and *Maintainability*. During evaluation, the SDK scans for prompt injection and includes any findings in the report.

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/create-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/create-light.png">
        <img src="./docs/screenshots/v07/en/create-light.png" width="100%" alt="Create editable skill drafts from conversations, documents, or GitHub repos">
      </picture>
      <br><b>Create skills</b><br>Generate and edit drafts from prompts, chats, docs, or repos
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/evaluation-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/evaluation-light.png">
        <img src="./docs/screenshots/v07/en/evaluation-light.png" width="100%" alt="Five-dimension quality evaluation and safety scan report">
      </picture>
      <br><b>Quality &amp; safety evaluation</b><br>Five-dimension ratings with safety findings and batch mode
    </td>
  </tr>
</table>

### 5. Usage & Settings

- **Usage** shows how often each skill was recommended, loaded, or added to a chat draft in the last 30 days. It also shows inactive skills and which ones have been mapped or evaluated.
- **Settings** lets you choose a language for SkillNet, connect to an OpenAI Embeddings-compatible service, and test the connection. Leave the key blank if the service allows anonymous access. Check connectivity and quota at the top. Open **Advanced settings** to configure GitHub tokens, mirrors, and custom models by task. Save or cancel changes to each group separately.

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/usage-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/usage-light.png">
        <img src="./docs/screenshots/v07/en/usage-light.png" width="100%" alt="30-day skill usage and coverage overview">
      </picture>
      <br><b>Usage</b><br>30-day activity, graph coverage, and inactive skill list
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/en/settings-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/en/settings-light.png">
        <img src="./docs/screenshots/v07/en/settings-light.png" width="100%" alt="Embedding model, diagnostics, and advanced model endpoint settings">
      </picture>
      <br><b>Settings</b><br>Embedding setup, diagnostics, mirrors, and per-task endpoints
    </td>
  </tr>
</table>

---

<span id="workflows"></span>

## 💬 Common Workflows

| Scenario | What you do or ask in DSH | Powered by |
| :--- | :--- | :--- |
| **Route within a library** | *"Use my reporting library to check this CSV for anomalies."* | Graph retrieval + `skillnet_route` |
| **Combine across libraries** | *"Pick skills from the reporting and charting libraries to validate data and generate plots."* | Cross-library routing (`libraryScope=combine`) |
| **Attach a specific skill** | Click the skill picker beside the chat input and select any library skill | Cross-library quick picker |
| **Turn a chat into a skill** | Open **Create → DSH conversation** or ask the agent to extract a skill draft | `skillnet_create` + editable draft history |
| **Evaluate a library or review usage** | Click **Batch evaluation** or open **Usage** to find unmapped or inactive skills | `skillnet_evaluate` + 30-day usage store |
| **Search and inspect public skills** | Switch to **Discover → Semantic**, inspect `SKILL.md` and scripts, then install | `skillnet_search` + `skillnet_inspect` |

---

<span id="architecture"></span>

## 🏗️ How It Works

```text
DeepSeek Harness Host (Cordis Runtime)
 ├─ React Sidebar Panel & Chat UI   client/entry.tsx  ──► bundled to src/panel.js
 ├─ Node Plugin Service & Tools     src/index.js + src/workspace.js + src/workspace/*
 └─ Persistent Python Worker        python/worker.py  ──► skillnet-ai==0.1.5 + <library>/.skillnet/
```

The plugin runs inside the DSH host without starting a separate web server. DSH services and agent tools register in `src/index.js`, while `src/workspace.js` wires library connections, settings, background jobs, and routing. SDK operations execute through a managed Python worker (`python/worker.py`) that reuses the host's active model via a structured host protocol unless a custom endpoint is explicitly selected.

### Model Roles & Protocols

| Capability | Default model | Optional custom endpoint | Embedding required? |
| :--- | :--- | :--- | :---: |
| **Discover, preview, install, quick picker** | None | — | No |
| **Graph building (`analyze`)** | DSH default or chosen conversation model | OpenAI Chat Completions API (*Custom analysis model*) | **Yes** |
| **Creation & evaluation** | DSH default or chosen conversation model | OpenAI Chat Completions API (*Custom analysis model*) | No |
| **Chat routing (with graph)** | Current chat's DSH model | DeepSeek Messages API (*Skill routing*) | **Yes** |
| **Chat routing (no graph / cross-library)** | Current chat's DSH model | DeepSeek Messages API (*Skill routing*) | No |

> [!NOTE]
> Endpoint URL and model name fields start empty and show saved plugin values or SDK-provided defaults. When only an analysis API key is set, a note beneath each field displays the SDK default in effect. When switching model services, enter the API key for the new service.

<details>
<summary><b>Registered DSH agent tools &amp; runtime skill</b></summary>

| Name | Role |
| :--- | :--- |
| `skillnet_route`, `skillnet_route_continue` | Route tasks against single or multiple local libraries and load or resume selected skills. |
| `skillnet_search`, `skillnet_inspect`, `skillnet_library` | Search the public SkillNet catalog, stage and inspect a package, and list available local and native DSH skills. |
| `skillnet_workspaces` | List connected local SkillNet libraries and their IDs. |
| `skillnet_create`, `skillnet_evaluate` | Start cancellable DSH background jobs for skill creation and five-dimension quality evaluation. |
| `skillnet_analyze`, `skillnet_analyze_submit` | Step-driven conversation analysis tools for host-driven graph construction. |
| `skillnet-discovery` *(runtime skill)* | Built-in guidance for searching, inspecting, and loading public skills safely. |

</details>

---

<span id="repository-layout"></span>

## 📦 Repository Layout

| Path | What's inside |
| :--- | :--- |
| [`src/`](src/) | DSH plugin entry (`index.js`), runtime setup, in-app updater, catalog/search, preview cache, and built client bundle (`panel.js`) |
| [`src/workspace/`](src/workspace/) | Modular workspace services for library `connections`, `settings`, background `jobs`, `routing`, `requests`, and `state` |
| [`client/`](client/) | React 19 + TypeScript sidebar workbench (`entry.tsx`), chat cards & quick picker (`chat/`), scoped CSS (`styles/`), and synced upstream workbench (`upstream/`) |
| [`python/`](python/) | Persistent Python worker (`worker.py`), host protocol & adapter, graph construction, embeddings, document preview, diagnostics, and GitHub downloads |
| [`locale/`](locale/) | English (`en.json`) and Simplified Chinese (`zh.json`) UI and error localizations |
| [`scripts/`](scripts/) | Client bundle builder (`build.mjs`), syntax checker (`check.mjs`), theme utilities, and showcase screenshot capture |
| [`test/`](test/) | Node (`*.test.js`) and Python (`*_test.py`) test suites |
| [`docs/`](docs/) | Logos and light/dark screenshots in [English](docs/screenshots/v07/en/) and [Chinese](docs/screenshots/v07/) |

### Local Development & Verification

Run with **Node.js >= 22.19** and an active **Python 3.10+** virtual environment. After editing `client/`, rebuild and commit the updated `src/panel.js` so DSH can load the checkout directly.

```powershell
npm ci
python -m pip install -r requirements.txt
npm run typecheck
npm run build
npm run check
npm test
python -m unittest discover -s test -p "*_test.py"
```

On Windows, run `npm run capture:showcase` to refresh the README screenshots. The [capture script](scripts/capture-showcase.mjs) uses a local DSH desktop installation, Playwright and Chromium to capture 13 views in both languages and themes at 2× resolution. Each run uses a temporary profile with sample skills and scripted model responses.

---

<span id="faq"></span>

## ❓ FAQ

- **SkillNet does not appear in the sidebar.**
  Make sure the plugin is enabled in DSH **Plugins**, then reload or restart DSH.
- **Initial dependency setup is slow or fails.**
  Switch to **China mirror** in the setup wizard, check **Installation log** for proxy errors, or set `DSH_SKILLNET_PYTHON` to an existing Python environment containing `skillnet-ai[ui,graph,dsh]==0.1.5`.
- **Discover times out or hits GitHub rate limits.**
  Click **Refresh**, try keyword search, or configure a GitHub token / download mirror under **Settings → Advanced settings**.
- **Can I use automatic routing before building a graph?**
  Yes. Without a graph, automatic routing matches against current skill descriptions in the library, and you can also pick skills manually from the chat composer.

---

<span id="roadmap"></span>

## 🗺️ Roadmap

- [x] Multi-library management, directory reconnection, and interactive 1-hop / 2-hop skill relationship graphs with `SKILL.md` source links.
- [x] Background graph construction with live 4-stage monitor, adaptive pacing, and resumable build history.
- [x] Automatic single-library and cross-library chat routing with interactive cards and composer quick picker.
- [x] Official catalog discovery (keyword + semantic search), pre-install preview with 7-day cache cleanup, and removed-skill restoration.
- [x] Multi-source skill creation (prompt, conversation, log, docs, GitHub), editable draft history, and 5-dimension / batch evaluation.
- [x] In-app plugin updates, 30-day usage summary, and task-grouped custom model / keyless embedding configuration.
- [ ] Compatibility updates for upcoming DeepSeek Harness releases.

---

<span id="citation"></span>

## 📄 Citation

If SkillNet or this DeepSeek Harness plugin is useful in your research or agent workflow, please cite the [SkillNet paper](https://arxiv.org/abs/2603.04448):

```bibtex
@article{liang2026skillnet,
  title={{SkillNet}: Create, Evaluate, and Connect {AI} Skills},
  author={Liang, Yuan and Zhong, Ruobin and Xu, Haoming and Jiang, Chen and Zhong, Yi and Fang, Runnan and Gu, Jia-Chen and Deng, Shumin and Yao, Yunzhi and Wang, Mengru and others},
  journal={arXiv preprint arXiv:2603.04448},
  year={2026}
}
```

---

<span id="related-projects"></span>

## 🔗 Related Projects

- **[zjunlp/SkillNet](https://github.com/zjunlp/SkillNet)** — Core SkillNet infrastructure, `skillnet-ai` Python SDK/CLI, SkillNet-Gym benchmarks, SkillNet-Fabric routing, and local browser UI.
- **[SkillNet Web Platform](http://skillnet.openkg.cn/)** — Public catalog indexing 500K+ GitHub skills, curated skill collections, and interactive demos.
- **[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)** — Open-source *everything-is-a-plugin* agent execution harness hosting this plugin.

---

<span id="acknowledgements"></span>

## 🙏 Acknowledgements

SkillNet for DeepSeek Harness builds on [SkillNet](https://github.com/zjunlp/SkillNet) (with the sidebar workbench adapted from the revision recorded in [`client/upstream/UPSTREAM.json`](client/upstream/UPSTREAM.json)) and runs on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and [Cordis](https://github.com/cordiverse/cordis). Third-party icons and attribution notices are listed in [NOTICE](NOTICE). We thank all contributors who helped build and test this plugin.

---

<span id="license"></span>

## ⚖️ License

Released under the [MIT License](LICENSE). See [NOTICE](NOTICE) for third-party and upstream attributions.

<div align="center">
  <br>
  <a href="#top">↑ Back to Top</a>
</div>
