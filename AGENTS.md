# LyricFlow

The project owner requests automatic commits and pushes after each completed change to this project. Run the relevant checks, review the diff, commit the intended changes and push to the tracking branch of `https://github.com/cyxgzy-commits/LyricsFlow.git`. The default branch is `main`. Report the commit and any push failure. Preserve unrelated user work and remote history.

Keep credentials in environment variables. Personal lessons, audio, local study records, dependency folders and private bundles stay outside Git. Keep `.env.example` free of real values.

Run `npm test` with Node.js 24. The desktop server and Vercel function share `api-handler.js`. Verify both entry points when changing APIs.
