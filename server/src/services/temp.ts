// Fictional sample data for testing AskCV's interview report.
export const resume = `
RIYA SHARMA
Full Stack Developer Intern Candidate | Ludhiana, India

SUMMARY
BCA student who builds web applications with React, TypeScript, Express,
and MongoDB. Interested in connecting clear interfaces to reliable APIs.
Most of my experience comes from building and debugging personal projects.

EDUCATION
Bachelor of Computer Applications, expected 2027
Relevant coursework: Database Management, Data Structures, Object Oriented
Programming, and Web Development.

TECHNICAL SKILLS
- Frontend: React, TypeScript, JavaScript, Tailwind CSS, Redux Toolkit.
- Backend: Node.js, Express, REST APIs, request validation, cookie sessions.
- Database: MongoDB and Mongoose, including schema design and basic indexes.
- Tools: Git, GitHub, Postman, and Chrome DevTools.

PROJECTS

Gallery App | React, TypeScript, Express, MongoDB, Cloudinary
- Built a paginated feed with infinite scrolling, image uploads, comments,
  and bookmarks. Added loading, empty, and error states for the feed.
- Stored image URLs in MongoDB and uploaded image files to Cloudinary.
- Prevented signed-out users from bookmarking posts and restricted post
  editing to the owner.
- Fixed duplicate posts when users scrolled quickly by blocking overlapping
  page requests and merging new results by post ID.

Polling App | Node.js, Express, MongoDB, Mongoose
- Built endpoints to create polls, submit votes, and fetch vote results.
- Validated that the chosen option belonged to the poll and that the poll
  was still open before accepting a vote.
- Added a compound unique index on poll ID and voter ID to prevent duplicate
  votes, including when two requests arrived at almost the same time.
- Tested successful requests and common errors using Postman.

Study Planner | React, TypeScript, Redux Toolkit
- Built a dashboard to create, filter, complete, and delete study tasks.
- Used Redux Toolkit so the task list and summary counts could read the
  same state. Kept form input and dialog state inside their components.
- Added responsive layouts for phones and desktop screens.
`.trim();

export const selfDescription = `
I'm a BCA student applying for my first full stack internship. I'm strongest
at building React screens and connecting them to Express APIs. When something
breaks, I usually reproduce it in the browser, check the network request, and
test the API separately in Postman to see where the behavior changes.

One bug I learned from was duplicate voting. I initially checked whether a
vote already existed before creating one. Two requests could both pass that
check, so I added a unique index and handled the database error in the API.
I can explain the fix, but I'd like to get better at discussing its tradeoffs
and how I would test it.

I have mostly worked on solo projects and college assignments. I use Git
branches and commits, and I want more practice reviewing pull requests and
working with feedback. I'm also learning automated tests and have only basic
experience with CI and deployment. For this interview, I want to practice
explaining my projects clearly and answering practical questions about React,
REST APIs, MongoDB, and debugging.
`.trim();

export const jobDescription = `
FULL STACK DEVELOPER INTERN | NORTHSTAR WORKSPACE (FICTIONAL)
Duration: 3 months | Level: Student or recent graduate

ABOUT THE ROLE
Help a small product team build a web app that lets users share and organize
documents. You'll work on features that span React screens, Express APIs, and
MongoDB. Each feature is reviewed by a developer before it ships.

RESPONSIBILITIES
- Build responsive React components and handle loading, empty, and error states.
- Create and maintain Express endpoints with input validation and clear errors.
- Write MongoDB queries for filtering and pagination. Add indexes when they
  match a real query or enforce a data rule.
- Use session authentication and check that users can only edit their own work.
- Reproduce bugs, explain their cause, and submit small pull requests with
  notes on how you verified the fix.
- Add automated tests for important API behavior, including invalid input and
  unauthorized requests.

REQUIRED SKILLS
- Familiarity with JavaScript or TypeScript, React hooks, and component state.
- Basic knowledge of HTTP methods, status codes, and REST APIs.
- Experience with MongoDB or another database in a project.
- Familiarity with Git branches and commits.
- Ability to explain a project decision and discuss what you would improve.

NICE TO HAVE
- API testing with Vitest, Jest, or Node's built-in test runner.
- Exposure to GitHub Actions, basic deployment, or reading application logs.
- Experience with accessibility, such as keyboard navigation and form labels.
`.trim();
