// Runs the simulation off the main thread so typing stays smooth.
import { analyse } from "./analysis.js";

onmessage = ({ data: p }) => {
  for (const message of analyse(p)) postMessage(message);
};
