// noinspection ES6TopLevelAwaitExpression
// Node.js runs this .mjs file as an ES module, where await at the top level is valid
// Skip Husky install in production and CI
// !! If you use docker, you should add CI=true to your docker file

if (process.env.NODE_ENV === 'production' || process.env.CI === 'true') {
  process.exit(0)
}
const husky = (await import('husky')).default
console.log(husky())
