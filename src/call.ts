import * as vscode from 'vscode'
import { CallHierarchyItem } from 'vscode'
import { output } from './extension'

export interface CallHierarchyNode {
    item: CallHierarchyItem
    children: CallHierarchyNode[]
}
export var strSet = new Set<string>()

async function getCallNode(
    entryItem: CallHierarchyItem,
    ignore: (item: vscode.CallHierarchyItem) => boolean,
    outgoing: Boolean = true
) {
    const command = outgoing
        ? 'vscode.provideOutgoingCalls'
        : 'vscode.provideIncomingCalls'
    const nodes = new Set<CallHierarchyNode>()
    const insertNode = async (node: CallHierarchyNode) => {
        output.appendLine('resolve: ' + node.item.name)
        nodes.add(node)
        console.log(typeof node, node.item.name)
        let calls:
            | vscode.CallHierarchyOutgoingCall[]
            | vscode.CallHierarchyIncomingCall[] = []
        try {
            calls = await vscode.commands.executeCommand(command, node.item)
        } catch (e) {
            console.log((e as Error).message)
            console.log(typeof node, node.item.name)
        }

        let exes: vscode.DocumentSymbol[] =
            await vscode.commands.executeCommand(
                'vscode.executeDocumentSymbolProvider',
                node.item.uri
            )

        for (const exe of exes) {
            if (exe.range.contains(node.item.range)) {
                searchText(exe, node.item, strSet, '')
            }
        }

        const funcBlock = '.func()'
        if (calls.length === 0 && node.item.name.length > funcBlock.length) {
            const subStr = node.item.name.substring(
                node.item.name.length - funcBlock.length
            )
            if (subStr === funcBlock) {
                // let exes: vscode.DocumentSymbol[] =
                //     await vscode.commands.executeCommand(
                //         'vscode.executeDocumentSymbolProvider',
                //         node.item.uri
                //     )
                for (const exe of exes) {
                    if (exe.range.contains(node.item.range)) {
                        let methods: vscode.CallHierarchyItem[] =
                            await vscode.commands.executeCommand(
                                'vscode.prepareCallHierarchy',
                                node.item.uri,
                                exe.selectionRange.start
                            )
                        if (methods.length > 0) {
                            const next = methods[0]
                            if (ignore(next)) {
                                output.appendLine(
                                    'ignore it in config, ' + next.name
                                )
                                break
                            }

                            let isSkip = false
                            for (const n of nodes) {
                                if (isEqual(n.item, next)) {
                                    output.appendLine(
                                        'skip, already resolve: ' + next.name
                                    )
                                    node.children.push(n)
                                    isSkip = true
                                }
                            }
                            if (isSkip) break

                            const child = { item: next, children: [] }
                            node.children.push(child)
                            await insertNode(child)
                        }
                        break
                    }
                }
            }
        }

        for (const call of calls) {
            const next =
                call instanceof vscode.CallHierarchyOutgoingCall
                    ? call.to
                    : call.from
            if (ignore(next)) {
                output.appendLine('ignore it in config, ' + next.name)
                continue
            }
            let isSkip = false
            for (const n of nodes) {
                if (isEqual(n.item, next)) {
                    output.appendLine('skip, already resolve: ' + next.name)
                    node.children.push(n)
                    isSkip = true
                }
            }
            if (isSkip) continue
            const child = { item: next, children: [] }
            node.children.push(child)
            await insertNode(child)
        }
    }
    const graph = { item: entryItem, children: [] as CallHierarchyNode[] }
    await insertNode(graph)
    return graph
}

async function searchText(
    node: vscode.DocumentSymbol,
    item: vscode.CallHierarchyItem,
    strSet: Set<string>,
    search: string | RegExp
) {
    // var list: string[] = []
    vscode.TextEdit
    const activeTextEditor = vscode.window.activeTextEditor!

    // https://github.com/microsoft/vscode/issues/15723
    // https://stackoverflow.com/questions/38279920/how-to-open-file-and-insert-text-using-the-vscode-api/39183552

    let doc = await vscode.workspace.openTextDocument(item.uri) // calls back into the provider
    const text = doc.getText(node.range)

    // var setting: vscode.Uri = vscode.Uri.parse(item.uri.toString())
    // vscode.window.registerCustomEditorProvider(item.uri.toString(),)
    // vscode.workspace.text(setting).then((a: vscode.TextDocument) => {
    //     vscode.window.showTextDocument(a, 1, false).then(e => {
    //         e.edit(edit => {
    //             edit.insert(new vscode.Position(0, 0), "Your advertisement here");
    //         });
    //     });
    // }, (error: any) => {
    //     console.error(error);
    //     debugger;
    // });

    // const text = activeTextEditor.document.getText(node.range)

    search = /ecode\.\w+/g

    const matchs = text.match(search)
    if (matchs !== null) {
        for (const str of matchs) {
            strSet.add(str)
        }
    }
}

export async function getIncomingCallNode(
    entryItem: CallHierarchyItem,
    ignore: (item: vscode.CallHierarchyItem) => boolean
) {
    return await getCallNode(entryItem, ignore, false)
}

export async function getOutgoingCallNode(
    entryItem: CallHierarchyItem,
    ignore: (item: vscode.CallHierarchyItem) => boolean
) {
    var result = await getCallNode(entryItem, ignore, true)
    for (const str of strSet) {
        console.log(str)
    }
    strSet.clear()
    return result
}

function isEqual(a: CallHierarchyItem, b: CallHierarchyItem) {
    return (
        a.name === b.name &&
        a.kind === b.kind &&
        a.uri.toString() === b.uri.toString() &&
        a.range.start.line === b.range.start.line &&
        a.range.start.character === b.range.start.character
    )
}
