// Entry point for scripts/simulate-decisions.ts (vite-node does not pass the script path in argv).
import { main } from "./simulate-decisions";

main(process.argv.slice(2));
