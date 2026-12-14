// getUser, imported from lib/session, is now getSession: the import and
// every use of it are renamed, and nothing else named getUser
module.exports = {
  description: "getUser in lib/session is now getSession",
  run(project) {
    for (const file of project.getSourceFiles()) {
      for (const declaration of file.getImportDeclarations()) {
        if (!declaration.getModuleSpecifierValue().endsWith("/lib/session")) {
          continue;
        }
        for (const named of declaration.getNamedImports()) {
          if (named.getName() !== "getUser") continue;
          if (named.getAliasNode()) named.setName("getSession");
          else named.getNameNode().rename("getSession");
        }
      }
    }
  },
};
