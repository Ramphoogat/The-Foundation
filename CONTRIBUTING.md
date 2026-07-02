# Contributing to The Foundation

Thank you for helping improve The Foundation. Contributions of all sizes are welcome, including bug fixes, documentation, new integrations, UI improvements, and agent workflow enhancements.

## Before You Begin

- Search existing issues and pull requests before starting work.
- Open an issue for large features or architectural changes so the approach can be discussed first.
- Never commit API keys, access tokens, passwords, personal data, or a populated `.env` file.
- Keep each contribution focused on one clear purpose.

## Development Setup

You will need:

- Node.js 20 or newer
- pnpm 9.15.0
- Git

Clone the repository and install dependencies:

```bash
git clone https://github.com/Ramphoogat/The-Foundation.git
cd The-Foundation
pnpm install
```

Copy the example environment file:

```bash
cp .env.example .env
```

Add any required provider keys to `.env` or configure them through the application settings. Do not commit your `.env` file.

Start the development servers:

```bash
pnpm dev
```

The UI runs on `http://localhost:5173` and the server runs on `http://localhost:8787`.

## Project Structure

- `ui/` contains the React and Vite frontend.
- `server/` contains the Express API and orchestration runtime.
- `packages/shared/` contains types shared by the frontend and server.
- `_vendor_agency-agents/` contains the bundled specialist-agent roster.
- `data/` contains the local JSON-backed application store.

## Making a Contribution

1. Fork the repository.
2. Create a descriptive branch from `main`:

   ```bash
   git checkout -b feature/short-description
   ```

3. Make your changes.
4. Keep the existing architecture and coding style unless the contribution intentionally changes them.
5. Update documentation when behavior, configuration, or setup changes.
6. Run the production build:

   ```bash
   pnpm build
   ```

7. Commit with a short, clear message:

   ```bash
   git commit -m "Add concise description of change"
   ```

8. Push your branch and open a pull request against `main`.

## Pull Request Guidelines

Your pull request should explain:

- What changed
- Why the change is needed
- How it was tested
- Any configuration or migration steps
- Screenshots or recordings for visible UI changes

Keep pull requests small enough to review comfortably. Address review feedback with additional commits instead of rewriting unrelated code.

## Adding or Updating Agents

Agent personas live in `_vendor_agency-agents/` as Markdown files. When changing them:

- Preserve the existing persona format and metadata conventions.
- Keep instructions specific, testable, and relevant to the agent's role.
- Avoid embedding secrets, private data, or environment-specific paths.
- Verify that the application can still load the agent roster.

## Reporting Bugs

Include:

- A clear description of the problem
- Steps to reproduce it
- Expected and actual behavior
- Your operating system, Node.js version, and browser
- Relevant logs or screenshots with sensitive information removed

## License

By contributing, you agree that your contributions will be licensed under the repository's [MIT License](LICENSE.md).
