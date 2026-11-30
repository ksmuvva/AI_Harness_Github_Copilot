# Troubleshooting

Start with `node harness/check.mjs doctor` in a terminal at the repository root. It says what is missing on your machine. Set-up itself is in the [README](../README.md).

## If something is wrong

| What you see | Likely cause | What to do |
|--------------|--------------|------------|
| The Hooks tab shows **Won't run** | The folder is not trusted, `chat.useHooks` is `false`, or an organisation policy has switched hooks off | The badge gives the reason. For a policy, ask your administrator. |
| `doctor` fails with `DOCTOR_HOOKS` | The hooks did not run, or could not read what Copilot sent | Check the Hooks tab and `node --version`, restart VS Code, make sure the chat used the Copilot target. If it persists, send `.harness/hook.log` to a code owner. |
| `doctor` fails with `DOCTOR_DOTNET` | The .NET runtime in `knowledge/stack.md` is not installed | Install that SDK or runtime. |
| `doctor` fails with `DOCTOR_SECOND_SOURCE` | Another AI assistant's file is in the repository | Remove it. See "Keep these out of the workspace" below. |
| Copilot writes code without showing a plan first | The skills did not load | Type `/` in the chat input and check that `plan-story` is listed. |
| An edit is denied with "is not in Planned changes" | Copilot tried to change a file the plan does not list | Correct behaviour. Copilot adds the file to the plan and tells you why, or leaves it. |
| An edit is denied with "is blocked by" | The story depends on a story that is not `done` | Correct behaviour. `node harness/check.mjs backlog` shows what each blocked story waits for. |
| A hook error appears in the chat | `harness/hook.mjs` failed | Report it with the output of `doctor`. |

For anything else, set `"chat.agentHost.agentDebugLog.enabled": true` in User settings, start a new chat, and open **Show Agent Debug Logs** from the Chat view `...` menu.

## Keep these out of the workspace

- **Other assistants' files.** Copilot also reads `AGENTS.md`, `GEMINI.md`, `.agents/skills/`, `.github/copilot/settings.json` and some other tools' dot-folders as live instructions or hooks. Any of them would be a second set of rules. `doctor` reports them.
- **MCP servers.** The harness ships none and needs none. A server in your user-level `~/.copilot/mcp-config.json` applies to every workspace; remove it or disable it for the session on the MCP Servers tab.

## Lines `doctor` prints that are warnings, not failures

| Line | Meaning | What to do |
|------|---------|------------|
| `NOT RECOGNISED: <names>` | Copilot used a tool the hook does not know, so the hook could not check or block it. | Send the line to a code owner. They add the name to `TOOL_KINDS` in `harness/lib.mjs`, with a test. |
| `NO PATH READ: <tool> (argument keys: ...)` | Copilot made an edit whose file the hook could not see, so the edit was not checked. | Send the line to a code owner. They add the argument key to `editPaths` in `harness/hook.mjs`, with a test. |

Neither stops your work: the pull-request check still applies every rule. Each code `doctor` and the check can print is explained in [harness.md](harness.md), section 7.
