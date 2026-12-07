// Amplify configured for the browser. Import from here, never from @aws-amplify/*
// directly: _app no longer configures Amplify, so it is only set up when a module
// that needs it loads this file.
//
// Pages that always use Amplify (signup, profile, forum) import this statically.
// Code that runs on every page (the auth context, the games banner) calls
// loadAmplify() from lib/amplify.js instead, so the ~300 KB of Amplify loads after
// the page is interactive, or not at all.
import { Amplify } from "@aws-amplify/core";
// Importing Auth and API registers them with Amplify before configure() runs.
import { Auth } from "@aws-amplify/auth";
import { API, graphqlOperation } from "@aws-amplify/api";
import config from "../aws-exports.js";

Amplify.configure({
  ...config,
  ssr: true,
});

export { Auth, API, graphqlOperation };
