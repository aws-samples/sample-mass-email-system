# Versioning Strategy

This document explains how versioning works for the Sample Mass Email System.

## Version Numbers

We use [Semantic Versioning](https://semver.org/) (MAJOR.MINOR.PATCH):
- **MAJOR**: Breaking changes or significant architectural updates
- **MINOR**: New features, backward-compatible
- **PATCH**: Bug fixes, backward-compatible

## Current Version

The current version is stored in the `VERSION` file at the project root: **1.0.0**

## Component Versioning

### WebApp (React Frontend)
- **Source of truth**: `WebApp/package.json` version field
- **Build-time injection**: Version, build timestamp, and git commit are injected during build
- **Display**: Shown in the user dropdown menu as "Version Info"
- **Files**:
  - `WebApp/package.json` - version number
  - `WebApp/src/version.js` - version info module

### CloudFormation Stack
- **Version**: Follows the VERSION file
- **Tracking**: Use git tags for releases (e.g., `v1.0.0`)

### Lambda Functions
- **Version**: Inherit from CloudFormation stack version
- **Tracking**: Lambda versions are managed by AWS automatically

## How to Update Versions

### For a new release:

1. **Update VERSION file**:
   ```bash
   echo "1.1.0" > VERSION
   ```

2. **Update WebApp package.json**:
   ```bash
   cd WebApp
   npm version minor  # or major/patch
   cd ..
   ```

3. **Commit and tag**:
   ```bash
   git add VERSION WebApp/package.json
   git commit -m "chore: bump version to 1.1.0"
   git tag -a v1.1.0 -m "Release version 1.1.0"
   ```

4. **Deploy**:
   ```bash
   ./my-deploy.sh
   ```

## Build-Time Version Injection

The WebApp build process automatically injects:
- **Version**: From `package.json`
- **Build Time**: UTC timestamp when build was created
- **Git Commit**: Short commit hash (7 characters)

These are available in the app via `VERSION_INFO` object:
```javascript
import { VERSION_INFO } from './version';

console.log(VERSION_INFO.version);    // "1.0.0"
console.log(VERSION_INFO.buildTime);  // "2026-02-04T21:30:00Z"
console.log(VERSION_INFO.gitCommit);  // "a7ad136"
```

## Viewing Version Information

### In the WebApp:
1. Log in to the application
2. Click your email address in the top-right corner
3. Look for "Version Info" in the dropdown menu
4. Shows: `v1.0.0 (a7ad136)`

### Via CLI:
```bash
# Overall solution version
cat VERSION

# WebApp version
node -p "require('./WebApp/package.json').version"

# Current git commit
git rev-parse --short HEAD
```

## Release Checklist

When preparing a new release:

- [ ] Update VERSION file
- [ ] Update WebApp/package.json version
- [ ] Update CHANGELOG.md (if you create one)
- [ ] Run tests
- [ ] Commit changes
- [ ] Create git tag
- [ ] Deploy to test environment
- [ ] Deploy to production
- [ ] Push commits and tags to GitLab

## Best Practices

1. **Always update both VERSION and package.json together**
2. **Use git tags for releases** (makes it easy to track what was deployed)
3. **Document breaking changes** in commit messages
4. **Test before tagging** a release
5. **Keep VERSION file in sync** with the latest git tag
