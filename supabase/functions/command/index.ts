import { handle } from "../_shared/voice.ts";

Deno.serve((request) => handle("command", request));
