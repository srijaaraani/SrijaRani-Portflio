/* =========================================================================
   STARTING / BACKUP CONTENT
   -------------------------------------------------------------------------
   Your live content is edited in the admin panel (/adm) and stored in the
   database (Supabase). This file is only:
   • the starting content the very first time, and
   • the backup the site shows if the database can't be reached.
   It is fine for it to be out of date; you don't need to edit it.

   ORDER: newest first on the page, except Education (oldest → newest).
   Icons: any name from the list at the bottom of js/icons.js.
   ========================================================================= */

window.PORTFOLIO = {
  /* ---------------- HERO / ABOUT ---------------- */
  profile: {
    firstName: "Srija",
    lastName: "Rani S",
    initials: "SR",
    tagline: "Designing calm, precise interfaces that feel effortless.",
    // 20–50 words
    description:
      "I'm a developer and designer who enjoys turning messy ideas into clean, thoughtful products. I care about the small details: clear structure, honest typography and motion that feels natural, so the people using my work never have to think twice.",
    location: "India",
    status: "Open to opportunities",
    // Connect: shown as the address, used by "Copy email" and the email buttons
    email: "srijaa.raani@gmail.com",
    // "Download resume" button: a Google Drive link to the file (set in the admin panel)
    resume: "",
  },

  /* ---------------- CURRENT STATUS (the tag at the top: "Currently at: [date]", then title, then subtitle) ----------------
     Leave title and subtitle empty to show profile.status ("Open to opportunities") instead. */
  current: { date: "", title: "", subtitle: "" },

  /* ---------------- CONNECT LINKS (buttons in Connect + icons in the hero) ----------------
     icon: one of the pixel icon names, e.g. github, linkedin, link */
  links: [
    { title: "GitHub", link: "https://github.com/srijaaraani", icon: "github" },
  ],

  /* ---------------- MARQUEE (one scrolling row: stack first, then the rest) ---------------- */
  marquee: {
    stack: ["HTML", "CSS", "JavaScript", "React", "Python", "Figma", "Git", "SQL"],
    other: ["UI Design", "Problem solving", "Prototyping", "Research", "Teamwork", "Writing", "Pixel art"],
  },

  /* ---------------- SKILL STACK ---------------- */
  skills: [
    {
      icon: "terminal",
      title: "Frontend Development",
      subtitle: "Building responsive, accessible interfaces with HTML, CSS, JavaScript and React.",
    },
  ],

  /* ---------------- PROJECTS ----------------
     tags: write any labels you like.
     link: leave "" if there is no link yet.          */
  projects: [
    {
      title: "Project Title",
      subtitle: "A short, one-to-two line summary of what the project does and why it matters.",
      tags: ["React", "Node.js", "MongoDB"],
      link: "https://github.com/srijaaraani",
    },
  ],

  creativeProjects: [
    {
      title: "Creative Project",
      subtitle: "A poster series, illustration, brand concept or anything you made for the joy of it.",
      tags: ["Figma", "Illustration"],
      link: "",
    },
  ],

  /* ---------------- CERTIFICATIONS ----------------
     link: paste your Google Drive "Anyone with the link" URL. */
  certifications: [
    {
      title: "Certificate Title",
      subtitle: "Issuing organisation · Month 2026",
      link: "https://drive.google.com/",
    },
  ],

  /* ---------------- EDUCATION (oldest → newest) ---------------- */
  education: [
    {
      period: "2022 — 2026",
      title: "B.Tech in Computer Science",
      place: "University Name, City",
      note: "Relevant coursework, CGPA or a highlight you're proud of.",
    },
  ],
};
