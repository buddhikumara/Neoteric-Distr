// cPanel Passenger loads a CommonJS entry point; Nitro's server uses ESM.
process.env.NODE_ENV ||= "production";
// The public cPanel URL must have HTTPS enabled (including HTTP redirection).
process.env.CPANEL_HTTPS_PROXY = "1";
// This startup file is specific to the neoterix.lk cPanel installation.
// Set before importing the server so a stale Passenger environment cannot
// select the non-www origin while requests arrive on www.
process.env.APP_ORIGIN = "https://www.neoterix.lk";
console.info("[neoteric-startup-v2] APP_ORIGIN=https://www.neoterix.lk CPANEL_HTTPS_PROXY=1");
import("./.output/server/index.mjs").catch((error) => {
  console.error("Unable to start Neoteric Distribution:", error);
  process.exitCode = 1;
});
