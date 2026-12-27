# Neue Version veröffentlichen

```
npm version patch
git push --follow-tags
```

`patch` macht zum Beispiel aus 1.0.1 die 1.0.2, `minor` die 1.1.0. GitHub baut danach die Programme und legt die Veröffentlichung an. Wer die Prüfung beim Start eingeschaltet hat, bekommt dann den Hinweis auf die neue Version.
