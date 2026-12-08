# Third-party notices and acknowledgements

## RefPack decompression — Kitlith and Ticki (MIT)

`src-tauri/src/compression.rs` is adapted from the RefPack decompressor in
[sims3-rs](https://github.com/kitlith/sims3-rs) by **Kitlith**, which is heavily
based on Ticki's LZ4 decoder from [tfs](https://github.com/redox-os/tfs).

```
Copyright (c) 2016 Ticki, 2018 Kitlith

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## The Sims 3 Package Interface (s3pi) — Peter L Jones

The package format knowledge used by the Manager — DBPF layout, resource type
ids, catalog resource types, and the Buy/Build category and subcategory values —
follows **Peter L Jones**'s [s3pi](https://sourceforge.net/projects/sims3tools/)
(also mirrored at [marcos4503/sims3-package-interface](https://github.com/marcos4503/sims3-package-interface)).
s3pi is licensed under the GNU GPL v3. It is used only as a technical reference;
no s3pi source code is included in this project.

## Font Awesome Free — subset

The UI icons in `src/ui/fonts/` are a subset of Font Awesome Free 6.7.2
(icons CC BY 4.0, fonts SIL OFL 1.1, code MIT). The full license text is in
`src/ui/fonts/LICENSE-FontAwesome.txt`; regenerate the subset with
`scripts/subset-icons.py`.

## Thanks

Thanks to Kitlith and Peter L Jones for the work that made The Sims 3 package
tools possible for the community.
