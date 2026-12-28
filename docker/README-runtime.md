# Runtime and third-party notices

The application retains LICENSE, LICENSE-PUBLIC.md, LICENSE-BBLIFE.txt and
THIRD_PARTY_NOTICES.md at /app. Scopes differ; they do not replace dependency licenses.

Node: official node:24.14.1-bookworm-slim build stage. Python: official
python:3.12.15-slim-bookworm runtime. Debian packages retain /usr/share/doc notices;
Python distributions retain their dist-info metadata/licenses in /opt/python;
Node packages retain their LICENSE/NOTICE files in node_modules. npm's own files
are under /usr/local/lib/node_modules/npm. Installed subscription CLIs retain their
package notices under /usr/local/lib/node_modules.

The core image excludes subscription CLIs. The subscriptions target explicitly
installs official packages at build time for an operator's own deployment.
Redistributing a built image with proprietary CLIs requires checking their then-current
distribution terms first; this repository does not grant rights to those products.
No credentials, business records or browser profiles are included.
