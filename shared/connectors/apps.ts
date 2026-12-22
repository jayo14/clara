import type { HatId } from "../hats";
import { type ConnectorId, isConnectorId } from "./catalog";

/**
 * The Connections page: every app it lists, in order. An app with a `connector` (or GitHub) can be
 * connected; the rest have no official way in for an agent yet, and the page says so.
 */

export type AppGroup = "code" | "google" | "messaging" | "social" | "work" | "payments";

export const APP_GROUPS: Record<AppGroup, { title: string; filter: string }> = {
  code: { title: "Code and dev", filter: "Code" },
  google: { title: "Google Workspace", filter: "Google Workspace" },
  messaging: { title: "Messaging", filter: "Messaging" },
  social: { title: "Social", filter: "Social" },
  work: { title: "Work tools", filter: "Work tools" },
  payments: { title: "Payments", filter: "Payments" },
};

export interface AppAccess {
  /** What Clara does without asking. */
  read: string;
  /** What she prepares or changes without anyone else seeing it. Absent when there is nothing like that. */
  write?: string;
  asks: string;
  never: string;
  /** How she uses it: which hat, or herself. */
  hat: HatId;
  tryIt: readonly string[];
}

export interface App {
  id: string;
  name: string;
  initials: string;
  group: AppGroup;
  blurb: string;
  access?: AppAccess;
}

const google = (read: string, asks: string, never: string, tryIt: readonly string[], write?: string): AppAccess => ({ read, write, asks, never, hat: "clara", tryIt });

export const APPS: readonly App[] = [
  {
    id: "github",
    name: "GitHub",
    initials: "GH",
    group: "code",
    blurb: "Repos, issues and pull requests",
    access: {
      read: "Read code, issues and pull requests in repos you pick",
      write: "Create branches and commit fixes on a branch",
      asks: "Push and open pull requests. Clara asks you every time",
      never: "Clara never merges into main, deletes repositories or changes settings.",
      hat: "developer",
      tryIt: ["Review {repo} and fix the critical issues", "Summarize my open pull requests"],
    },
  },
  {
    id: "gitlab",
    name: "GitLab",
    initials: "GL",
    group: "code",
    blurb: "Repos and merge requests",
    access: google("Read issues, merge requests and pipelines", "Create or change anything", "Clara never changes a project without your yes in the chat.", ["Summarize my open merge requests"]),
  },
  {
    id: "vercel",
    name: "Vercel",
    initials: "Vc",
    group: "code",
    blurb: "Deployments and logs",
    access: google("Read projects, deployments and logs", "Deploy or change a project", "Clara never changes a project without your yes in the chat.", ["Why did my last deployment fail?"]),
  },
  {
    id: "supabase",
    name: "Supabase",
    initials: "Sb",
    group: "code",
    blurb: "Databases and auth",
    access: google("Read projects, schemas and logs", "Run SQL or change anything", "Clara never runs SQL without your yes in the chat.", ["Review my database schema for problems"]),
  },
  {
    id: "linear",
    name: "Linear",
    initials: "Li",
    group: "code",
    blurb: "Issues and projects",
    access: google("Search and read issues, projects and cycles", "Create, change or comment on issues", "Clara never changes an issue without your yes in the chat.", ["What's assigned to me this week?"]),
  },
  {
    id: "sentry",
    name: "Sentry",
    initials: "Se",
    group: "code",
    blurb: "Errors and releases",
    access: google("Read errors, events and releases", "Change or resolve issues", "Clara never changes a project without your yes in the chat.", ["What are the most frequent errors this week?"]),
  },
  {
    id: "gmail",
    name: "Gmail",
    initials: "Gm",
    group: "google",
    blurb: "Read, search and draft. Sending asks you.",
    access: google(
      "Search and read your mail",
      "Send a message. Clara asks you every time",
      "Clara never sends or deletes mail without your yes in the chat.",
      ["Summarize what needs a reply today", "Draft a follow-up to my last invoice"],
      "Write drafts that stay in your drafts folder",
    ),
  },
  {
    id: "calendar",
    name: "Google Calendar",
    initials: "Ca",
    group: "google",
    blurb: "Events and free time",
    access: google("Read your calendars and free time", "Create, move or cancel an event", "Clara never changes your calendar without your yes in the chat.", ["Plan my week around my calendar"]),
  },
  {
    id: "drive",
    name: "Google Drive",
    initials: "Dr",
    group: "google",
    blurb: "Files and folders",
    access: google("Find and read your files", "Create, share or move a file", "Clara never changes files she didn't create.", ["Find the latest version of our proposal"]),
  },
  {
    id: "sheets",
    name: "Google Sheets",
    initials: "Sh",
    group: "google",
    blurb: "Read and edit spreadsheets",
    access: google("Read your spreadsheets", "Change a spreadsheet", "Clara never edits a sheet without your yes in the chat.", ["Check my budget sheet for mistakes"]),
  },
  {
    id: "docs",
    name: "Google Docs",
    initials: "Dc",
    group: "google",
    blurb: "Read and edit documents",
    access: google("Read your documents", "Change a document", "Clara never edits a document without your yes in the chat.", ["Summarize a document for me"]),
  },
  {
    id: "slides",
    name: "Google Slides",
    initials: "Sl",
    group: "google",
    blurb: "Read and edit decks",
    access: google("Read your decks", "Change a deck", "Clara never edits a deck without your yes in the chat.", ["Review my deck and suggest cuts"]),
  },
  {
    id: "slack",
    name: "Slack",
    initials: "Sk",
    group: "messaging",
    blurb: "Read channels. Posting asks you.",
    access: google("Search messages and read channels", "Post a message. Clara asks you every time", "Clara never posts without your yes in the chat.", ["Catch me up on what I missed today"]),
  },
  { id: "whatsapp", name: "WhatsApp Business", initials: "Wa", group: "messaging", blurb: "Templates and replies" },
  { id: "telegram", name: "Telegram", initials: "Tg", group: "messaging", blurb: "Bots and channels" },
  { id: "instagram", name: "Instagram", initials: "Ig", group: "social", blurb: "Insights. Every post asks you." },
  { id: "facebook", name: "Facebook", initials: "Fb", group: "social", blurb: "Pages and insights. Posts ask you." },
  { id: "x", name: "X", initials: "X", group: "social", blurb: "Read timelines. Posts ask you." },
  { id: "linkedin", name: "LinkedIn", initials: "In", group: "social", blurb: "Profile and posts. Posts ask you." },
  {
    id: "notion",
    name: "Notion",
    initials: "No",
    group: "work",
    blurb: "Pages and databases",
    access: google("Search and read pages and databases", "Create or change a page", "Clara never edits a page without your yes in the chat.", ["Find our meeting notes from last week"]),
  },
  {
    id: "figma",
    name: "Figma",
    initials: "Fi",
    group: "work",
    blurb: "Files and comments",
    access: google("Read files, variables and screenshots", "Change a file or comment", "Clara never edits a file without your yes in the chat.", ["Review this design for accessibility"]),
  },
  { id: "trello", name: "Trello", initials: "Tr", group: "work", blurb: "Boards and cards" },
  { id: "paystack", name: "Paystack", initials: "Ps", group: "payments", blurb: "Transactions. Moving money asks you." },
  { id: "flutterwave", name: "Flutterwave", initials: "Fw", group: "payments", blurb: "Transactions and payouts" },
  {
    id: "stripe",
    name: "Stripe",
    initials: "St",
    group: "payments",
    blurb: "Payments and customers",
    access: google("Look up customers, payments and balances", "Change anything or move money", "Clara never moves money without your yes in the chat.", ["Which invoices are overdue?"]),
  },
];

export const appById = (id: string): App | undefined => APPS.find((a) => a.id === id);

/** The catalog connector behind an app, if Clara can reach it that way. */
export const connectorOfApp = (app: App): ConnectorId | undefined => (isConnectorId(app.id) ? app.id : undefined);
