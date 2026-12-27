# ORCHID-ORM docs

[Read docs here](https://orchid-orm.netlify.app/)

## Contributing

Install and start:

```sh
npm i
npm start
## pnpm also works for start
pnpm start
```

The guides are in [src/guide](./src/guide). Configure the sidebar in [src/.vitepress/config.mts](./src/.vitepress/config.mts).

This markdown command indicates that this method is also has documentation in the code comments,
and when updating info in the docs, need to also update it in the method's comment.

```
[//]: # 'has JSDoc'
```

If you ran `pnpm i` in the root of the repository, a commit hook formats `md` files for you.

Methods starting with `_` such as `_select` are "private" and perhaps will be removed in future for the sake of bundle size,
because bundle size is important for the serverless.
