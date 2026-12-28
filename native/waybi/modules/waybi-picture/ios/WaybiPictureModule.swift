import ExpoModulesCore
import UIKit

/// The app's side is `../index.ts`. iOS draws the map and what is over it together, so the window is pictured as it is.
public class WaybiPictureModule: Module {
  private static let folder = "problem-pictures"
  private static let quality: CGFloat = 0.75

  public func definition() -> ModuleDefinition {
    Name("WaybiPicture")

    AsyncFunction("take") { (longSide: Int) throws -> [String: Any]? in
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      guard let window = scenes.compactMap({ $0.keyWindow }).first, window.bounds.width > 0 else { return nil }
      let bounds = window.bounds
      let format = UIGraphicsImageRendererFormat()
      format.scale = min(window.screen.scale, CGFloat(longSide) / max(bounds.width, bounds.height))
      format.opaque = true
      let picture = UIGraphicsImageRenderer(bounds: bounds, format: format).image { _ in
        window.drawHierarchy(in: bounds, afterScreenUpdates: false)
      }
      guard let jpeg = picture.jpegData(compressionQuality: Self.quality) else { return nil }
      let files = FileManager.default
      let folder = files.temporaryDirectory.appendingPathComponent(Self.folder, isDirectory: true)
      // Only one picture is ever wanted, so an older one that was never thrown away goes here.
      try? files.removeItem(at: folder)
      try files.createDirectory(at: folder, withIntermediateDirectories: true)
      let file = folder.appendingPathComponent("\(UUID().uuidString).jpg")
      try jpeg.write(to: file)
      return [
        "uri": file.absoluteString,
        "width": Int(bounds.width * format.scale),
        "height": Int(bounds.height * format.scale),
      ]
    }.runOnQueue(.main)
  }
}
