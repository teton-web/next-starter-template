# Publishing a public template

Use only synthetic examples. Preserve the MIT license, font attribution and public provider names. Keep work logs, screenshots, local editor state, personal details and customer material outside the published files. Use ordinary descriptive commit messages without ticket prefixes. Review both author and committer identity.

## Before committing

1. Put any additional private identifiers in an untracked `.public-check.local.json` or set `PUBLIC_CHECK_FILE` to a JSON file outside this repository. Use a JSON array of literal strings, each at least three characters long. Matching ignores case. Never share the list or add a test containing a real identifier.
2. Stage only reviewed paths. Run `bun run check:public --template` on the index. Add `--worktree` to also check current tracked and non-ignored files. A failed check reports only the category of finding. Inspect the candidate privately.
3. Open each new image, screenshot, document and video. Check visible text, initials, thumbnails, attribution and embedded metadata. Automated checks inspect file names, text, common image metadata and locally configured terms. They cannot recognize arbitrary names, OCR pixels or unpack every file format.
4. Commit, then run `bun run check:public --template --ref HEAD` from the full repository. This walks the commit messages, identities and trees reachable from the exact proposed commit. Verify the same SHA immediately before publishing.

Template mode also rejects ticket identifiers. It is automatic while the package has the starter name. A renamed product can adopt its own identity. Keep local rules aligned with the repository you are reviewing.

## Changing history

After a history reset, clone again into an empty folder. Preserve local work privately, inspect individual patches and reapply only approved changes. Do not pull or merge unrelated old branches. Recreate dependency updates against the current development branch.

Verify the default branch, integration branch, tags and a fresh clone. Separately review old pull requests, hosted releases, cached pages and forks. Replacing branches cannot remove every copy. [GitHub's history cleanup guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository) describes the limits on pull-request references and provider intervention. Keep identifying details out of public reports. Obtain owner approval before contacting anyone or replacing a repository.
