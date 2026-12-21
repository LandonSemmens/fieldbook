// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "FieldbookFoundationModels",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "FieldbookFoundationModels",
            targets: ["FoundationModelsPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0")
    ],
    targets: [
        .target(
            name: "FoundationModelsPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor")
            ],
            path: "ios/Sources/FoundationModelsPlugin")
    ]
)
