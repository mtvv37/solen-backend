import { boot } from "./runtime";

try {
  boot();
} catch {
  // The store must keep working whatever happens here.
}
