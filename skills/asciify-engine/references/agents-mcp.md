# AI Agents, MCP Server & `@asciify` shadcn Setup (`asciify-engine` v5.7.0)

Connect any coding agent to the **Asciify MCP server** (protocol `2025-11-25`, `outputSchema`, `completion/complete`, **13** hosted HTTP / **16** local stdio tools, **22** verified recipes, **10** built-in prompts, and **35** skill docs) and install any of the **27** shadcn/ui components via the `@asciify` namespace.

## One-Command Interactive Setup

Run `npx asciify-engine init` inside any project to detect your framework & coding agents, wire the MCP server, configure the `@asciify` shadcn namespace, and install the Asciify agent skill automatically.

Or install the Agent Skill standalone (Claude Code, Codex, Cursor, Windsurf, OpenCode, skills.sh):

```bash
npx skills add ayangabryl/asciify-engine --skill asciify-engine
```

## Two MCP Transports

| Transport | Endpoint / Command | Tools | Best for |
| --- | --- | :---: | --- |
| **Hosted Streamable HTTP** (zero install) | `https://asciify.org/mcp` | **13** | Instant setup in Cursor, Claude Code, VS Code, Windsurf, remote/cloud sandboxes |
| **Local stdio** (`npx`) | `npx -y asciify-engine mcp` | **16** | Adds local `asciify_image`, `asciify_text` (31 FIGlet fonts), and `asciify_background_frame` (pure-Node PNG/SVG/ANSI/JSON) |

## Client Setup Recipes

### 1. Claude Code

```bash
# Hosted Streamable HTTP (zero install)
claude mcp add --transport http asciify https://asciify.org/mcp

# Local stdio (adds local image/GIF/video/3D/FIGlet/frame tools)
claude mcp add asciify -- npx -y asciify-engine mcp
```

### 2. Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "asciify": {
      "url": "https://asciify.org/mcp"
    },
    "asciify-local": {
      "command": "npx",
      "args": ["-y", "asciify-engine", "mcp"]
    }
  }
}
```

### 3. VS Code (`.vscode/mcp.json`)

```json
{
  "servers": {
    "asciify": {
      "type": "http",
      "url": "https://asciify.org/mcp"
    }
  }
}
```

For local stdio in VS Code, use `"type": "stdio"`, `"command": "npx"`, `"args": ["-y", "asciify-engine", "mcp"]`.

### 4. Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "asciify": {
      "command": "npx",
      "args": ["-y", "asciify-engine", "mcp"]
    }
  }
}
```

### 5. OpenAI Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.asciify]
command = "npx"
args = ["-y", "asciify-engine", "mcp"]
```

### 6. Windsurf (`~/.codeium/windsurf/mcp_config.json`)

```json
{
  "mcpServers": {
    "asciify": {
      "serverUrl": "https://asciify.org/mcp"
    }
  }
}
```

### 7. Zed (`settings.json`)

```json
{
  "context_servers": {
    "asciify": {
      "command": {
        "path": "npx",
        "args": ["-y", "asciify-engine", "mcp"]
      }
    }
  }
}
```

### 8. Gemini CLI (`~/.gemini/settings.json`)

```json
{
  "mcpServers": {
    "asciify": {
      "httpUrl": "https://asciify.org/mcp"
    }
  }
}
```

## `@asciify` shadcn Registry (All 27 Items — 100% Component Coverage)

Add the `@asciify` namespace once to `components.json`:

```json
{
  "registries": {
    "@asciify": "https://asciify.org/r/{name}.json"
  }
}
```

Then install any of the **27** items (all **25** flagship components + **2** dither utilities) into `components/asciify/<slug>.tsx`:

```bash
npx shadcn@latest add @asciify/ascii-hero
npx shadcn@latest add @asciify/silk-veil
npx shadcn@latest add @asciify/dual-reality
# Or without components.json namespace:
npx shadcn@latest add https://asciify.org/r/ascii-hero.json
```

All **27** slugs: `ascii-hero`, `asciify-background`, `asciify-globe`, `dither-gradient`, `dither-image`, `dither-pattern`, `dither-studio`, `wave-transition`, `wrapped-field`, `silk-veil`, `voice-orb`, `text-decode`, `ascii-wordmark`, `ascii-compare`, `spatial-relight`, `luxury-field`, `glyph-odometer`, `stream-text`, `dual-reality`, `variable-copy`, `morph-hero`, `image-accordion`, `ascii-video`, `ascii-dropzone`, `ascii-disintegrate`, `ascii-chart`, `ai-thinking`.

## MCP Tools, Prompts, Resources & Autocomplete

### Tools (**13** HTTP + **3** Local Stdio = **16**)

- **Discovery & Recommendation (`outputSchema` + `structuredContent`)**: `asciify_catalog`, `asciify_recommend`, `asciify_validate`, `asciify_dither_svg`
- **Verified Codegen & Recipes**: `asciify_background_code`, `asciify_component_code` (strictly typed across Vanilla, React, Next.js, shadcn `@/components/asciify/<slug>`, Vue 3, Svelte 5, Angular 19, Astro, SolidJS & Web Components `/elements`), `asciify_recipe` (**22** recipes)
- **Diagrams & Docs**: `asciify_fix_diagram`, `asciify_table`, `asciify_box`, `asciify_tree`, `asciify_options`, `asciify_docs`
- **Local Stdio Media Tools**: `asciify_image` (image/GIF/video/3D/base64 → ASCII/Octant/OKLab dither/SVG/PNG/GIF/MP4), `asciify_text` (31 FIGlet fonts), `asciify_background_frame` (pure-Node deterministic background frame)

### Built-in Prompts (**10**)

`add-footer-wordmark`, `add-shader-background`, `add-ai-agent-ui`, `setup-asciify-mcp`, `add-dither-effect`, `add-remotion-ascii`, `build-custom-creative-ascii`, `add-framework-ascii`, `add-python-ascii`, `add-shadcn-component`.

### Resources, URI Templates & `completion/complete`

- Static resources: `asciify://skill`, `asciify://catalog`, and `asciify://docs/<topic>`
- URI templates: `asciify://docs/{topic}`, `asciify://recipe/{id}`, `asciify://preset/{id}`
- `completion/complete` (`capabilities.completions`): autocompletes all prompt arguments (`preset`, `finish`, `palette`, `charset`, `algorithm`, `framework`, `component`, `client`, `hover`, `task`) and resource template parameters (`topic`, `id`).

## Related Guides

- Framework adapters (React, Vue, Svelte, Angular, Astro, Solid, Web Components): [frameworks.md](frameworks.md)
- CLI commands & flags: [cli.md](cli.md)
- Full 25-component catalog: [components.md](components.md)
