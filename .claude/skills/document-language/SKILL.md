---
name: document-language
description: Mandatory before adding or changing any generated document (contract, annex, rebate form, special terms, PDF print) or a template kind, a template language, or the language a print uses. One language chain for mail and documents, bodies are uploaded files in ru and en.
---

# Document language

Related: `email-templates` (mail) uses the same language chain; do not write a second one.

## Where the language comes from

One chain, in `@mivend/plugin-site-language` (`resolve-language.ts`):

1. the explicit `languageCode` query of a shop request (admin-api requests skip it: the dashboard always sends `en`);
2. the Global Settings custom field `defaultLanguage` (Vendure admin, Settings, Global settings; checked against Available Languages);
3. env `SITE_DEFAULT_LANGUAGE` (`ru` or `en`, default `en`, an invalid value fails boot).

`SiteLanguageService.resolve(ctx)` is that chain for services and resolvers; mail handlers call `resolveEmailLanguage` (the same function). A document print may also carry an explicit `language` argument (`printContractDocument(language)`), which wins over the chain. Never store a recipient language on a counterparty or partner (owner 2026-12-31: the language comes from the mivend parameters).

## How a print picks the body

`DocumentTemplatePdfService.printLanguage(ctx, kind, requested)` returns the requested language only when that body is approved, else `ru`; `renderPdf(ctx, kind, values, language)` prints exactly the language it is given and refuses an unapproved body. Resolve once, build the values for the resolved language (date format, `...En` / `...Ru` placeholders), then render. Rebate and special-terms prints go through `SiteLanguageRenderer`, so they follow the chain too.

## Bodies

A body is data: an uploaded HTML file per kind and language (`document_template`, unique `(kind, language)`), approved per language by the approver right. Bodies never enter the repository, a test or a doc (public repo). The Russian text is the binding one: an English body says so in one clause. A new kind needs both a `ru` and an `en` body.

## How to see the language in effect

Global Settings `defaultLanguage` in the admin; the public query `siteDefaultLanguage`; the env value on the server; a print log shows the resolved language.

## Add a language

Add the code to `SITE_LANGUAGES` (`plugin-site-language/src/types.ts`) and `TEMPLATE_LANGUAGES` (a guard test keeps them equal), a subject per mail and `body.<lang>.hbs` per mail type (`email-templates`), a card per kind in the print templates page (it lists every kind and language), then upload and approve a body per kind.

## Add a kind

Add it to `TEMPLATE_KINDS` with its placeholders (language-specific words come as `...Ru` and `...En` pairs), then both bodies. Test: unit for the values in both languages, int for the print fallback (`document-template-languages.int.test.ts`).
