<a id="top"></a>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-logo-light.png">
    <img src="./docs/assets/skillnet-logo-light.png" width="260" alt="SkillNet for DeepSeek Harness">
  </picture>

  <h1>SkillNet for DeepSeek Harness</h1>

  <p>
    <b>Bring SkillNet into DeepSeek Harness to discover, organize, map, route, author, and evaluate reusable AI agent skills in the desktop app.</b>
  </p>

  <p>
    <a href="https://www.npmjs.com/package/skillnet-dsh/v/0.7.2"><img src="https://img.shields.io/badge/npm-0.7.2-078b6b?logo=npm&logoColor=white" alt="skillnet-dsh 0.7.2 on npm"></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-0.2.2--rc.5-1d7660" alt="DeepSeek Harness 0.2.2-rc.5"></a>
    <a href="https://pypi.org/project/skillnet-ai/"><img src="https://img.shields.io/badge/skillnet--ai-0.1.5-223744?logo=pypi&logoColor=white" alt="skillnet-ai 0.1.5"></a>
    <a href="https://arxiv.org/abs/2603.04448"><img src="https://img.shields.io/badge/arXiv-2603.04448-b31b1b?logo=arxiv&logoColor=white" alt="arXiv 2603.04448"></a>
    <a href="https://github.com/zjunlp/SkillNet-dsh/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License: MIT"></a>
  </p>

  <p>
    <a href="#quick-start"><b>🚀 Quick Start</b></a> &nbsp;·&nbsp;
    <a href="#workspace"><b>🧠 Skill Workspace</b></a> &nbsp;·&nbsp;
    <a href="http://skillnet.openkg.cn/"><b>🌐 SkillNet Hub</b></a> &nbsp;·&nbsp;
    <a href="https://www.npmjs.com/package/skillnet-dsh"><b>📦 npm</b></a> &nbsp;·&nbsp;
    <a href="https://arxiv.org/abs/2603.04448"><b>📄 Paper</b></a> &nbsp;·&nbsp;
    <a href="./README_zh.md"><b>🇨🇳 简体中文</b></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Node.js-22.19%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.19+">
    <img src="https://img.shields.io/badge/React%2019-61DAFB?logo=react&logoColor=black" alt="React 19">
    <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
    <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+">
    <img src="https://img.shields.io/badge/Cordis-Plugin-4e7388" alt="Cordis Plugin">
  </p>

  <p>
    <b>SkillNet for DeepSeek Harness</b> (<code>skillnet-dsh</code>) is the DeepSeek Harness desktop plugin in the ZJUNLP <a href="https://github.com/zjunlp/SkillNet"><b>SkillNet</b></a> project family, built on <a href="https://pypi.org/project/skillnet-ai/"><code>skillnet-ai</code></a> and the <a href="https://arxiv.org/abs/2603.04448">SkillNet</a> framework.
  </p>
</div>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/library-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/library-light.png">
    <img src="./docs/screenshots/v07/library-light.png" width="100%" alt="SkillNet My Library and interactive skill relationship graph">
  </picture>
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
- [🔐 Privacy & Local Data](#privacy)
- [⭐ Star History](#star-history)

</details>

---

<span id="news"></span>

## 📢 News

- **[2026-12]** 📦 **`skillnet-dsh` v0.7.2** published on [npm](https://www.npmjs.com/package/skillnet-dsh) — adds library directory reconnection, task-grouped custom model endpoints, keyless embedding support, editable creation drafts, 7-day preview cache expiration, side-by-side Python discovery, and modularized workspace and Python adapters.
- **[2026-12]** ✨ **v0.7.1** — renamed package and plugin loader ID to `skillnet-dsh`, added direct cross-library skill loading, routing toggle, live 4-stage graph build monitor with adaptive concurrency, in-app plugin updates, persistent Python runtime, and China mirror fallback.
- **[2026-11]** 🧭 **v0.7.0** — added the 30-day usage summary, cross-library quick skill picker, and UI polish across light and dark themes.
- **[2026-11]** 🔗 **v0.6.0** — added multi-library routing, recommendation-only mode, managed skill operations, and resumable graph builds.
- **[2026-11]** 🎉 **v0.5.0** — initial public release of SkillNet for DeepSeek Harness.

---

<span id="why"></span>

## 🎯 Why SkillNet for DSH

A small folder of `SKILL.md` files is easy to manage by hand. Once a collection grows to dozens or hundreds of skills across projects, it becomes hard to track what is installed, understand how skills compose, choose the right one during chat, or turn working documents and conversations into reusable skills.

- 🗂️ **Multi-library organization** — connects automatically to your DSH personal skills folder (**My Library**), supports standalone or linked folders by domain, and lets you reconnect moved directories without losing metadata.
- 🕸️ **Skill relationship graphs with source trace** — builds directed `compose_with` and undirected `similar_to` graphs in the background with 1-hop / 2-hop views, resumable build history, and line-level jumps (`L5`, `L7`) into `SKILL.md`.
- 🧭 **Graph-assisted chat routing & quick picker** — automatically matches single-library or cross-library skills during conversations, or attaches skills directly to your chat draft from any library without copying files.
- 🔎 **Public catalog discovery** — browse the official SkillNet catalog by stars or search by keyword and semantic intent, inspect `SKILL.md` and bundled files before installing, and restore removed packages anytime.
- ✍️ **Multi-source authoring & 5-dimension evaluation** — turn prompts, DSH conversations, task logs, Office/PDF/Markdown documents, or GitHub repositories into editable `SKILL.md` drafts and evaluate them across *Safety*, *Completeness*, *Executability*, *Cost Awareness*, and *Maintainability*.
- 🔌 **Host model reuse by default** — uses your DSH default model or a selected conversation's model without a separate API key, while still supporting custom OpenAI-compatible or DeepSeek Messages endpoints per task.
- 🎨 **Native DSH integration** — adapts automatically to host light/dark themes and Simplified Chinese / English locales, with secrets stored only in the DSH credential service.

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

**Updating an installed plugin.** If you installed by package name, open **Settings → Plugin version** in SkillNet and select **Check for updates**. When a compatible release is available, select **Update now**, then quit and reopen DSH after the update finishes. For a local directory installation, update the plugin files in that directory and restart DSH.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/setup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/setup-light.png">
    <img src="./docs/screenshots/v07/setup-light.png" width="460" alt="First-run SkillNet runtime setup wizard">
  </picture>
</div>

> [!TIP]
> If dependency installation is slow on your network, switch to **China Mirror** in the setup wizard, inspect **Installation log** for proxy details, or point `DSH_SKILLNET_PYTHON` to an existing environment.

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
| **My Library** | Manage personal, standalone, and linked skill folders; inspect `SKILL.md`; build and explore relationship graphs; run single or batch evaluations; check 30-day usage. |
| **Discover** | Browse the official SkillNet catalog by stars or search by keyword / semantic intent; preview package contents and catalog ratings; install to any library or restore removed skills. |
| **Create** | Generate editable `SKILL.md` drafts from prompts, DSH conversations, task logs, documents, or GitHub repos; reopen saved records to refine, evaluate, or install. |
| **Settings** | Configure embedding endpoints, network/quota diagnostics, GitHub mirrors/tokens, and optional per-task custom model endpoints. |
| **Chat Integration** | Automatic single-library and cross-library routing (`skillnet_route`) with interactive result cards, plus a cross-library quick skill picker beside the chat composer. |

### 1. Organize Local Skills & Relationship Graphs

On first launch, SkillNet connects to your DSH personal skill folder (**My Library**). Under **Manage**, you can create standalone libraries by domain or link existing local folders. If a folder is renamed or moved, click the link icon next to the directory notice to reconnect it (for managed libraries, keep the parent folder's library manifest intact).

- **Graph inspection & source trace**: Click **Build / Update graph** to analyze directed *compose* and undirected *similar* relationships in 1-hop / 2-hop graph or table views (on first use, SkillNet prompts for an OpenAI Embeddings-compatible base URL and model name, validates the connection, saves the settings, and continues the build). Select any edge to inspect usage scenarios and click line chips (`L5`, `L7`) to jump directly to the corresponding lines in `SKILL.md`.
- **Live progress & resumable builds**: Graph construction runs as a background job with a 4-stage progress monitor and adaptive pacing; progress is persisted continuously so cancelled runs can resume directly from **Build history**.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/relation-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/relation-light.png">
    <img src="./docs/screenshots/v07/relation-light.png" width="100%" alt="Relationship inspector with scenario evidence and SKILL.md line links">
  </picture>
</div>

*Select a node or edge to review its capability profile, usage scenarios, and exact `SKILL.md` line citations.*

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/build-monitor-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/build-monitor-light.png">
        <img src="./docs/screenshots/v07/build-monitor-light.png" width="100%" alt="Live graph build progress monitor">
      </picture>
      <br><b>Build progress</b><br>Live stage status, cache reuse, and adaptive concurrency
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/build-history-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/build-history-light.png">
        <img src="./docs/screenshots/v07/build-history-light.png" width="100%" alt="Resumable graph build history">
      </picture>
      <br><b>Build history</b><br>Per-run timings and resume from saved progress after cancellation
    </td>
  </tr>
</table>

### 2. Auto-Routing & Quick Selection in Chat

- **Automatic routing** is enabled by default (toggleable anytime from the top bar). When routing within a library with a built graph, SkillNet retrieves relevant skills for your task and expands along graph edges to add similar or complementary candidates before the model chooses. You can name a specific library or let SkillNet choose one automatically. When you explicitly ask to combine skills across multiple libraries, the model selects directly from each library's current skill descriptions rather than single-library graph retrieval. Results render as a compact card in the conversation showing source libraries, reasons, and load status.
- **Quick picker**: When you already know what you need, open the quick picker beside the chat composer to search across all connected libraries and attach skills directly to your draft without copying them into your personal folder.

<table align="center">
  <tr>
    <td width="58%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/route-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/route-light.png">
        <img src="./docs/screenshots/v07/route-light.png" width="100%" alt="In-chat SkillNet routing result card">
      </picture>
      <br><b>In-chat routing card</b><br>Matched skills, source libraries, rationales, and load states
    </td>
    <td width="42%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/quick-picker-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/quick-picker-light.png">
        <img src="./docs/screenshots/v07/quick-picker-light.png" width="100%" alt="Cross-library quick skill picker in chat composer">
      </picture>
      <br><b>Quick skill picker</b><br>Filter across libraries and attach directly to your draft
    </td>
  </tr>
</table>

### 3. Discover, Preview & Restore Public Skills

**Discover** connects to the official SkillNet catalog and browses by repository stars by default:

- **Keyword search**: enter a skill name or term; sorts by relevance by default, or switch to stars or recent updates.
- **Semantic search**: describe your task in natural language; retrieves up to 100 matches above a default similarity threshold of `0.70` and pages through them locally at 18 items per page (browse and keyword modes also display 18 items per page).
- **Preview, install & restore**: click **View** to read formatted instructions, raw `SKILL.md`, bundled scripts, and existing catalog evaluations. Click **Install**, choose a target library, and select **Confirm installation**. Ordinary preview caches expire automatically after 7 days of inactivity. Uninstalled skills can be restored from **Manage → Removed skills**.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/discover-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/discover-light.png">
    <img src="./docs/screenshots/v07/discover-light.png" width="100%" alt="Discover public skills from the official SkillNet catalog">
  </picture>
</div>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/package-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/package-light.png">
    <img src="./docs/screenshots/v07/package-light.png" width="75%" alt="Preview skill instructions, bundled files, and evaluation before installation">
  </picture>
</div>

### 4. Author New Skills & Quality Evaluation

- **Create from real work**: open **Create** to generate structured `SKILL.md` drafts from a **Task description**, **DSH conversation**, **task log**, **document** (`Markdown` / `TXT` / `DOCX` / `PPTX` / `PDF`), or **GitHub repository**. Edit the draft directly inside the modal and reopen the same creation record later to keep refining, evaluating, or installing it. If another window has saved changes, copy your edits, reopen the draft, and merge them.
- **Five-dimension quality evaluation**: click **Evaluate draft** (or evaluate an installed skill) or run **Batch evaluation** across an entire library. Reports grade *Safety*, *Completeness*, *Executability*, *Cost Awareness*, and *Maintainability*. During evaluation, the SDK scans for prompt injection and includes any findings in the report.

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/create-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/create-light.png">
        <img src="./docs/screenshots/v07/create-light.png" width="100%" alt="Create editable skill drafts from conversations, documents, or GitHub repos">
      </picture>
      <br><b>Create skills</b><br>Generate and edit drafts from prompts, chats, docs, or repos
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/evaluation-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/evaluation-light.png">
        <img src="./docs/screenshots/v07/evaluation-light.png" width="100%" alt="Five-dimension quality evaluation and safety scan report">
      </picture>
      <br><b>Quality &amp; safety evaluation</b><br>Five-dimension ratings with safety findings and batch mode
    </td>
  </tr>
</table>

### 5. Usage & Settings

- **Usage**: inspect skill activity over the last 30 days (recommendations, loads, and chat draft additions), per-skill activity counts, graph and evaluation coverage, and inactive skills.
- **Settings**: configure any OpenAI Embeddings-compatible service (with optional blank API key for anonymous endpoints) and test the connection inline; run network/quota checks at the top; configure GitHub tokens/mirrors and per-task custom model endpoints under **Advanced settings**. Each settings group can be saved or cancelled independently.

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/usage-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/usage-light.png">
        <img src="./docs/screenshots/v07/usage-light.png" width="100%" alt="30-day skill usage and coverage overview">
      </picture>
      <br><b>Usage</b><br>30-day activity, graph coverage, and inactive skill list
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/settings-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/settings-light.png">
        <img src="./docs/screenshots/v07/settings-light.png" width="100%" alt="Embedding model, diagnostics, and advanced model endpoint settings">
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
| **Route within a library** | *"Use my reporting library to check anomalies in this CSV."* | Graph retrieval + `skillnet_route` |
| **Combine across libraries** | *"Pick skills from the reporting and charting libraries to validate data and generate plots."* | Cross-library routing (`libraryScope=combine`) |
| **Attach a specific skill** | Click the skill picker beside the chat input and select any library skill | Cross-library quick picker |
| **Turn a chat into a skill** | Open **Create → DSH Conversation** or ask the agent to extract a skill draft | `skillnet_create` + editable draft history |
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
| [`docs/`](docs/) | Dual-theme logos (`assets/`) and v0.7 light/dark UI screenshots (`screenshots/v07/`) |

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

---

<span id="faq"></span>

## ❓ FAQ

- **SkillNet does not appear in the sidebar.**
  Make sure the plugin is enabled in DSH **Plugins**, then reload or restart DSH.
- **Initial dependency setup is slow or fails.**
  Switch to **China Mirror** in the setup wizard, check **Installation log** for proxy errors, or set `DSH_SKILLNET_PYTHON` to an existing Python environment containing `skillnet-ai[ui,graph,dsh]==0.1.5`.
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

---

<span id="privacy"></span>

## 🔐 Privacy & Local Data

- **Credential isolation**: API keys and GitHub tokens are stored exclusively in the DeepSeek Harness credential service.
- **Non-destructive local management**: Disconnecting a library or uninstalling the plugin never deletes your local skill folders or saved analysis data.

<details>
<summary><b>Default local storage locations</b></summary>

| Data | Path |
| :--- | :--- |
| Personal library (DSH personal skills) | `DSH_HOME/skills/` |
| Standalone libraries | `DSH_HOME/skillnet/libraries/<name>/skills/` |
| Plugin settings, jobs &amp; usage logs | `DSH_HOME/skillnet/` |
| Graph snapshots &amp; analysis caches | `<library-dir>/.skillnet/` |

</details>

---

<span id="star-history"></span>

## ⭐ Star History

<p align="center">
  <a href="https://github.com/zjunlp/SkillNet-dsh"><img src="https://img.shields.io/github/stars/zjunlp/SkillNet-dsh?style=social" alt="GitHub Stars"></a>
</p>

<div align="center">
  <a href="https://star-history.com/#zjunlp/SkillNet-dsh&Date"><img src="https://api.star-history.com/svg?repos=zjunlp/SkillNet-dsh&type=Date" width="70%" alt="Star history chart"></a>
</div>

<div align="center">
  <br>
  <a href="#top">↑ Back to Top</a>
</div>
