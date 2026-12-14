// Changes a file, then fails: upgrade must write none of it
module.exports = {
  description: "a fix that fails halfway",
  run(project) {
    project.getSourceFiles()[0].insertText(0, "// half done\n");
    throw new Error("cannot finish");
  },
};
