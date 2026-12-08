# OblivionOS â€" Your 24/7 Local AI Agent Operating System

## a) What This Is (One-Page Overview)

**OblivionOS** is a pixel-art AI operating system that lives on your own computer and works for you 24/7 â€" completely free, with **zero paid APIs** and **zero cloud accounts**.

When you open OblivionOS in your browser, you see the whole system from above (like *The Sims* meets a tactical ops HUD). You never walk around as a character and you never have to juggle five separate AI chats. Instead, you only talk to **one Boss**:

- **Jarvis (The Boss / Director)** â€" sits at The Bridge. Jarvis knows everything happening across the system, remembers your previous projects, and turns your plain-English requests into real work.

Under Jarvis is a **System Operator Team** of four specialist AIs who physically move to their stations, sit at their desks, show live status bubbles, and run real tools on files inside your safe `workspace/` folder:

1. **Friday (Builder)** â€" writes code, scripts, and project files.
2. **Edith (Librarian)** â€" reads files, searches notes, and writes clean summaries.
3. **Karen (Clerk)** â€" creates checklists, plans, and updates `notes/system-log.md`.
4. **Jocasta (Scout)** â€" audits your workspace, tests scripts safely, and checks your computer's free RAM.

Because OblivionOS is built for older 8 GB RAM laptops (like a **Surface Pro 6** with integrated graphics), it uses **pure Canvas 2D** instead of heavy 3D/WebGL engines, saves state in **plain JSON files**, and runs local AI models **one at a time** through **Ollama**. If Ollama is turned off, OblivionOS still runs in **Local Rule Engine** mode so you can test real file work right away.

---

## b) Step-by-Step Installation Guide (No Jargon)

You only need two free programs on your computer: **Node.js** and **Ollama**.

1. **Install Node.js (Free)**
   - Go to `https://nodejs.org` and click the big **LTS** download button.
   - Run the installer and click **Next** until it finishes.
2. **Install Ollama (Free Local AI Brain)**
   - Go to `https://ollama.com` and download Ollama for Windows, Mac, or Linux.
   - Open your terminal (on Windows: press the Windows key, type `cmd`, and press Enter).
   - Type this command and press Enter to download a tiny, fast model that fits easily in 8 GB RAM:
     ```bash
     ollama pull qwen2.5:3b
     ```
     *(If your computer feels very tight on memory, use `ollama pull qwen2.5:1.5b` instead.)*
3. **Open the OblivionOS Folder**
   - Unzip or clone this folder onto your computer (for example, `Desktop/OblivionOS`).
   - Open your terminal inside that folder.
4. **Install OblivionOS's Packages**
   - Type this once and wait ~20 seconds:
     ```bash
     npm install
     ```
5. **Start OblivionOS**
   - Type:
     ```bash
     npm run dev
     ```
   - Open your web browser and go to **`http://localhost:3000`**.
   - You will immediately see the system from above and **Jarvis** waiting on the right!

---

## c) How to Start It 24/7 (Auto-Restart & Low Idle Power)

OblivionOS runs inside **one tiny Node process** (~60â€“110 MB of RAM). You can **close your browser tab completely** â€" the system keeps running in the background with almost 0% CPU until you open `http://localhost:3000` again.

### On Windows (Surface Pro 6 / Laptop)
1. Double-click **`scripts/start.bat`**.
2. Keep that small black window minimized (it runs the built-in **Watchdog**, which automatically restarts OblivionOS in 3 seconds if it ever crashes).
3. In Windows Power Settings, set **Plugged in -> Sleep** to **Never** (you can let the screen turn off after 5 minutes to save electricity).

### On Mac or Linux
1. Run one command in the OblivionOS folder:
   ```bash
   chmod +x scripts/start.sh
   ./scripts/start.sh --24-7
   ```
2. To start OblivionOS automatically every time a Linux PC boots, copy `scripts/OblivionOS.service` to `/etc/systemd/system/OblivionOS.service`, edit your username/path, and run:
   ```bash
   sudo systemctl enable --now OblivionOS
   ```

### Pure Headless Mode (Zero Screen Needed)
```bash
npm run headless
```

---

## d) How to Use It Day-to-Day

1. **Watch from the God View**
   - Drag the map to pan gently; scroll or use the `+` / `-` buttons to zoom.
   - Click any agent or workshop to inspect their memory journal, assigned skills, relationships, and recent tool outputs.
2. **Talk ONLY to Jarvis (The Boss)**
   - Type any goal into the **Boss Command Desk** on the right, such as:
     - *"Audit our workspace and check how much free RAM we have."*
     - *"Summarize team-charter.md and create a daily checklist."*
     - *"Build a small JavaScript script that counts words in our notes."*
     - *"Give me a status update on the team."*
   - Jarvis decides who should do what, sends them to their benches, watches them run real local tools, and reports back with clickable links to every file they created.
3. **Check Real Files Anytime**
   - Click **Workspace** in the top bar (or open the `workspace/` folder on your computer) to see every script, note, and ledger your team produced.

---

## e) How to Add New Agents and Skills

You can add both **inside the web app** (click **Skills** in the top bar) OR by editing simple files:

### Add a New Skill (No Coding Required)
1. Create a new Markdown file inside the `skills/` folder, e.g. `skills/study-coach.md`:
   ```markdown
   ---
   id: study-coach
   name: Study Coach
   description: Turn notes in the workspace into short quiz flashcards.
   preferredRoles: librarian, clerk
   allowedTools: fs_list, fs_read, fs_write
   ---
   Read the requested note file, then write 5 clear Q&A flashcards into notes/flashcards.md.
   ```
2. Click **Reload Skills** in the **Skills** tab (or refresh) and assign it to any agent.

### Add a New Employee Agent
1. Open the **Skills** tab -> **Recruit Team Member**.
2. Choose a name, title, role, workshop station, and starter skills.
3. Click **Add to Team** â€" they appear immediately on the system map and Jarvis can start delegating to them!

---

## f) Hardware Performance Notes & Recommended Ollama Models (8 GB RAM)

Designed and budgeted specifically for a **4-core / 8-thread CPU (1.6â€“3.4 GHz), 8 GB RAM total, integrated GPU**:

| Component | Typical Idle RAM | Active Peak RAM | Why It Stays Fast |
| :--- | :--- | :--- | :--- |
| OblivionOS Server (Node + JSON) | ~65 MB | ~110 MB | Single process, no Docker, no heavy database server |
| Browser Tab (Pure Canvas 2D) | ~35 MB | ~55 MB | Zero WebGL/Phaser overhead; throttles to 8 FPS when idle, 0 FPS when tab closed |
| Ollama Local Model | 0 MB (auto-unloads after 5m) | 1.1 â€“ 2.2 GB | Serialized queue (`maxConcurrency = 1`) + `num_ctx: 2048` prevents memory swapping |

### Best Local Models for 8 GB RAM
1. **Ternary Bonsai 8B (1.58-bit GGUF, ~1.75 GB RAM)** â€” *Best intelligence-per-megabyte.* Uses true 1.58-bit ternary weights (`-1, 0, +1`) so an 8B brain fits effortlessly inside 8 GB RAM. Import its GGUF into Ollama via a Modelfile (`ollama create ternary-bonsai:8b -f Modelfile`) and pick it in OblivionOS's **Guide & Engine** tab.
2. **`qwen2.5:1.5b` (~1.1 GB RAM)** â€” *Fastest on CPU-only laptops.* Great responses in seconds on a Surface Pro 6 with plenty of RAM left for everyday browsing.
3. **`qwen2.5:3b` (~2.0 GB RAM)** â€” *Recommended everyday default.* Very reliable at planning delegations, writing short Node scripts, and summarizing workspace notes.
4. **`llama3.2:3b` (~2.0 GB RAM)** â€” *Great conversational tone for Jarvis.* Smooth speed on 4-core CPUs when `num_ctx` is set to `2048`.

### Safety Guarantee
- Agents **cannot** read or modify files outside the `./workspace/` folder.
- Agents **cannot** run arbitrary shell commands; `shell_safe` only permits explicitly allowlisted, non-destructive checks (`system-info`, `node-version`, `line-count`, and running `.js` scripts inside `./workspace/`).
